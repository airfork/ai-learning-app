import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { app } from 'electron'

let db: Database.Database | null = null

export function getDatabase(): Database.Database {
  if (db) return db

  const userDataPath = app.getPath('userData')
  const dbPath = path.join(userDataPath, 'learning-platform.db')

  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  return db
}

export function initializeDatabase(): void {
  const database = getDatabase()

  const schemaPath = path.join(__dirname, 'schema.sql')
  const schema = fs.readFileSync(schemaPath, 'utf-8')

  database.exec(schema)

  // Migrate: add assigned_port to projects if missing
  const hasAssignedPort = database.prepare(
    "SELECT COUNT(*) as cnt FROM pragma_table_info('projects') WHERE name='assigned_port'"
  ).get() as { cnt: number }
  if (hasAssignedPort.cnt === 0) {
    database.exec('ALTER TABLE projects ADD COLUMN assigned_port INTEGER')
  }

  // Migrate: add verification_status to projects if missing
  const hasVerificationStatus = database.prepare(
    "SELECT COUNT(*) as cnt FROM pragma_table_info('projects') WHERE name='verification_status'"
  ).get() as { cnt: number }
  if (hasVerificationStatus.cnt === 0) {
    database.exec('ALTER TABLE projects ADD COLUMN verification_status TEXT')
  }

  // Assign ports to existing projects that have a run_command but no assigned_port
  const projectsNeedingPorts = database.prepare(
    "SELECT id FROM projects WHERE run_command IS NOT NULL AND assigned_port IS NULL"
  ).all() as { id: string }[]
  if (projectsNeedingPorts.length > 0) {
    const usedPorts = database.prepare(
      'SELECT assigned_port FROM projects WHERE assigned_port IS NOT NULL'
    ).all() as { assigned_port: number }[]
    const usedSet = new Set(usedPorts.map(r => r.assigned_port))
    let nextPort = 10000
    for (const proj of projectsNeedingPorts) {
      while (usedSet.has(nextPort) && nextPort < 20000) nextPort++
      database.prepare('UPDATE projects SET assigned_port = ? WHERE id = ?').run(nextPort, proj.id)
      usedSet.add(nextPort)
      nextPort++
    }
  }

  // Migrate: rename process_registry to process_runs
  const hasProcessRegistry = database.prepare(
    "SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='process_registry'"
  ).get() as { cnt: number }
  if (hasProcessRegistry.cnt > 0) {
    const hasProcessRuns = database.prepare(
      "SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='process_runs'"
    ).get() as { cnt: number }
    if (hasProcessRuns.cnt === 0) {
      database.exec(`
        CREATE TABLE process_runs (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          pid INTEGER,
          command TEXT NOT NULL,
          cwd TEXT NOT NULL,
          port INTEGER,
          status TEXT NOT NULL DEFAULT 'running',
          started_at TEXT,
          stopped_at TEXT,
          exit_code INTEGER,
          log_file TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        )
      `)
      database.exec(`
        INSERT INTO process_runs (id, project_id, pid, command, cwd, port, status, started_at, log_file, created_at, updated_at)
        SELECT id, project_id, pid, command, cwd, port, status, started_at, log_file, created_at, updated_at
        FROM process_registry
      `)
      database.exec('DROP TABLE process_registry')
      database.exec('CREATE INDEX IF NOT EXISTS idx_process_runs_status ON process_runs(status)')
      database.exec('CREATE INDEX IF NOT EXISTS idx_process_runs_project ON process_runs(project_id, started_at)')
    }
  }

  // Default projects directory at ~/AILearningProjects
  const defaultProjectsDir = path.join(os.homedir(), 'AILearningProjects')

  // Create the directory if it doesn't exist
  if (!fs.existsSync(defaultProjectsDir)) {
    fs.mkdirSync(defaultProjectsDir, { recursive: true })
  }

  // Insert default settings if not exist
  const insertSetting = database.prepare(`
    INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
  `)

  const defaults = [
    ['projects_directory', defaultProjectsDir],
    ['max_parallel_generators', '2'],
    ['max_iterations_per_task', '3'],
    ['quality_threshold', '3.5'],
    ['max_tasks_per_project', '20'],
    ['embedding_strategy', 'local'],
    ['refresh_interval_minutes', '5']
  ]

  for (const [key, value] of defaults) {
    insertSetting.run(key, value)
  }
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}
