import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface ProcessRow {
  id: string
  project_id: string
  pid: number | null
  command: string
  cwd: string
  started_at: string | null
  status: 'running' | 'stopped' | 'crashed'
  port: number | null
  log_file: string | null
  created_at: string
  updated_at: string
}

export interface ProcessRecord {
  id: string
  projectId: string
  pid: number | null
  command: string
  cwd: string
  startedAt: string | null
  status: 'running' | 'stopped' | 'crashed'
  port: number | null
  logFile: string | null
  createdAt: string
  updatedAt: string
}

function rowToRecord(row: ProcessRow): ProcessRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    pid: row.pid,
    command: row.command,
    cwd: row.cwd,
    startedAt: row.started_at,
    status: row.status as ProcessRecord['status'],
    port: row.port,
    logFile: row.log_file,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function createProcess(data: {
  projectId: string
  pid: number
  command: string
  cwd: string
  port?: number
  logFile?: string
}): ProcessRecord {
  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO process_registry (id, project_id, pid, command, cwd, started_at, status, port, log_file, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?, ?, ?)
  `).run(id, data.projectId, data.pid, data.command, data.cwd, now, data.port ?? null, data.logFile ?? null, now, now)

  return getProcessById(id)!
}

export function getProcessById(id: string): ProcessRecord | null {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM process_registry WHERE id = ?').get(id) as ProcessRow | undefined
  return row ? rowToRecord(row) : null
}

export function getProcessesByProjectId(projectId: string): ProcessRecord[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM process_registry WHERE project_id = ? ORDER BY started_at DESC').all(projectId) as ProcessRow[]
  return rows.map(rowToRecord)
}

export function getProcessesByStatus(status: ProcessRecord['status']): ProcessRecord[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM process_registry WHERE status = ? ORDER BY started_at DESC').all(status) as ProcessRow[]
  return rows.map(rowToRecord)
}

export function getRunningProcesses(): ProcessRecord[] {
  return getProcessesByStatus('running')
}

export function getAllProcesses(): ProcessRecord[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM process_registry ORDER BY started_at DESC').all() as ProcessRow[]
  return rows.map(rowToRecord)
}

export function updateProcessStatus(id: string, status: ProcessRecord['status']): ProcessRecord | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE process_registry SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
  return getProcessById(id)
}

export function updateProcessPort(id: string, port: number): ProcessRecord | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE process_registry SET port = ?, updated_at = ? WHERE id = ?').run(port, now, id)
  return getProcessById(id)
}

export function deleteProcess(id: string): void {
  const db = getDatabase()
  db.prepare('DELETE FROM process_registry WHERE id = ?').run(id)
}

export function markAllRunningAsCrashed(): number {
  const db = getDatabase()
  const now = new Date().toISOString()
  const result = db.prepare("UPDATE process_registry SET status = 'crashed', updated_at = ? WHERE status = 'running'").run(now)
  return result.changes
}

export function cleanupOldProcesses(daysOld: number = 7): number {
  const db = getDatabase()
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - daysOld)
  const result = db.prepare("DELETE FROM process_registry WHERE status != 'running' AND updated_at < ?").run(cutoff.toISOString())
  return result.changes
}
