import { getDatabase } from '../db.js'

interface Settings {
  projectsDirectory: string
  maxParallelGenerators: number
  maxIterationsPerTask: number
  qualityThreshold: number
  maxTasksPerProject: number
  embeddingStrategy: 'local' | 'codex' | 'hybrid'
  refreshIntervalMinutes: number
}

const SETTING_KEYS = {
  projectsDirectory: 'projects_directory',
  maxParallelGenerators: 'max_parallel_generators',
  maxIterationsPerTask: 'max_iterations_per_task',
  qualityThreshold: 'quality_threshold',
  maxTasksPerProject: 'max_tasks_per_project',
  embeddingStrategy: 'embedding_strategy',
  refreshIntervalMinutes: 'refresh_interval_minutes'
}

export function getSetting(key: string): string | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?')
  const row = stmt.get(key) as { value: string } | undefined
  return row ? row.value : null
}

export function setSetting(key: string, value: string): void {
  const db = getDatabase()
  const stmt = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `)
  stmt.run(key, value)
}

export function getAllSettings(): Settings {
  const db = getDatabase()
  const stmt = db.prepare('SELECT key, value FROM settings')
  const rows = stmt.all() as Array<{ key: string; value: string }>

  const settings: Record<string, string> = {}
  for (const row of rows) {
    settings[row.key] = row.value
  }

  return {
    projectsDirectory: settings.projects_directory || '',
    maxParallelGenerators: parseInt(settings.max_parallel_generators || '2'),
    maxIterationsPerTask: parseInt(settings.max_iterations_per_task || '3'),
    qualityThreshold: parseFloat(settings.quality_threshold || '3.5'),
    maxTasksPerProject: parseInt(settings.max_tasks_per_project || '20'),
    embeddingStrategy: (settings.embedding_strategy || 'local') as Settings['embeddingStrategy'],
    refreshIntervalMinutes: parseInt(settings.refresh_interval_minutes || '5')
  }
}

export function updateSettings(updates: Partial<Settings>): void {
  const db = getDatabase()
  const stmt = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `)

  for (const [camelKey, dbKey] of Object.entries(SETTING_KEYS)) {
    if (camelKey in updates) {
      const value = updates[camelKey as keyof Settings]
      stmt.run(dbKey, String(value))
    }
  }
}
