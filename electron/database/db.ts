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
