import { getDatabase } from '../db'
import { v4 as uuidv4 } from 'uuid'
import * as threadsRepo from './generation-threads'
import * as tasksRepo from './generation-tasks'
import * as messagesRepo from './generation-messages'

interface Project {
  id: string
  path: string
  name: string
  status: 'pending' | 'generating' | 'complete' | 'needs_review' | 'error'
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
  assignedPort: number | null
  verificationStatus: 'passed' | 'failed' | null
  concepts: string[]
  patterns: string[]
  domain: string | null
  complexity: number | null
  prerequisites: string[]
  teaches: string[]
  summary: string | null
  lessonFile: string | null
  keyFiles: string[]
  readingOrder: string[]
  generatedAt: string | null
  lastIndexed: string | null
  generationThreadId: string | null
  createdAt: string
  updatedAt: string
}

interface DbProjectRow {
  id: string
  path: string
  name: string
  status: string
  languages: string
  frameworks: string
  has_tests: number
  package_manager: string | null
  run_command: string | null
  assigned_port: number | null
  verification_status: string | null
  concepts: string
  patterns: string
  domain: string | null
  complexity: number | null
  prerequisites: string
  teaches: string
  summary: string | null
  lesson_file: string | null
  key_files: string
  reading_order: string
  generated_at: string | null
  last_indexed: string | null
  generation_thread_id: string | null
  created_at: string
  updated_at: string
}

function rowToProject(row: DbProjectRow): Project {
  return {
    id: row.id,
    path: row.path,
    name: row.name,
    status: row.status as Project['status'],
    languages: JSON.parse(row.languages),
    frameworks: JSON.parse(row.frameworks),
    hasTests: Boolean(row.has_tests),
    packageManager: row.package_manager,
    runCommand: row.run_command,
    assignedPort: row.assigned_port ?? null,
    verificationStatus: (row.verification_status as Project['verificationStatus']) ?? null,
    concepts: JSON.parse(row.concepts),
    patterns: JSON.parse(row.patterns),
    domain: row.domain,
    complexity: row.complexity,
    prerequisites: JSON.parse(row.prerequisites),
    teaches: JSON.parse(row.teaches),
    summary: row.summary,
    lessonFile: row.lesson_file,
    keyFiles: JSON.parse(row.key_files),
    readingOrder: JSON.parse(row.reading_order),
    generatedAt: row.generated_at,
    lastIndexed: row.last_indexed,
    generationThreadId: row.generation_thread_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function getAllProjects(): Project[] {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM projects ORDER BY created_at DESC')
  const rows = stmt.all() as DbProjectRow[]
  return rows.map(rowToProject)
}

export function getProjectById(id: string): Project | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM projects WHERE id = ?')
  const row = stmt.get(id) as DbProjectRow | undefined
  return row ? rowToProject(row) : null
}

export function createProject(data: { path: string; name: string }): Project {
  const db = getDatabase()
  const id = uuidv4()
  const now = new Date().toISOString()

  const stmt = db.prepare(`
    INSERT INTO projects (
      id, path, name, status, languages, frameworks, has_tests,
      concepts, patterns, prerequisites, teaches, key_files, reading_order,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  stmt.run(
    id,
    data.path,
    data.name,
    'pending',
    JSON.stringify([]),
    JSON.stringify([]),
    0,
    JSON.stringify([]),
    JSON.stringify([]),
    JSON.stringify([]),
    JSON.stringify([]),
    JSON.stringify([]),
    JSON.stringify([]),
    now,
    now
  )

  return getProjectById(id)!
}

export function updateProject(id: string, data: Partial<Project>): Project {
  const db = getDatabase()
  const now = new Date().toISOString()

  const updates: string[] = []
  const values: unknown[] = []

  const fieldMap: Record<string, string> = {
    path: 'path',
    name: 'name',
    status: 'status',
    languages: 'languages',
    frameworks: 'frameworks',
    hasTests: 'has_tests',
    packageManager: 'package_manager',
    runCommand: 'run_command',
    assignedPort: 'assigned_port',
    verificationStatus: 'verification_status',
    concepts: 'concepts',
    patterns: 'patterns',
    domain: 'domain',
    complexity: 'complexity',
    prerequisites: 'prerequisites',
    teaches: 'teaches',
    summary: 'summary',
    lessonFile: 'lesson_file',
    keyFiles: 'key_files',
    readingOrder: 'reading_order',
    generatedAt: 'generated_at',
    lastIndexed: 'last_indexed',
    generationThreadId: 'generation_thread_id'
  }

  const jsonFields = ['languages', 'frameworks', 'concepts', 'patterns', 'prerequisites', 'teaches', 'keyFiles', 'readingOrder']

  for (const [camelKey, dbKey] of Object.entries(fieldMap)) {
    if (camelKey in data) {
      updates.push(`${dbKey} = ?`)
      let value = data[camelKey as keyof Project]

      if (jsonFields.includes(camelKey)) {
        value = JSON.stringify(value)
      } else if (camelKey === 'hasTests') {
        value = value ? 1 : 0
      }

      values.push(value)
    }
  }

  if (updates.length === 0) {
    return getProjectById(id)!
  }

  updates.push('updated_at = ?')
  values.push(now)
  values.push(id)

  const stmt = db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`)
  stmt.run(...values)

  return getProjectById(id)!
}

export function deleteProject(id: string): void {
  const db = getDatabase()

  // Clean up associated generation threads first
  const threads = threadsRepo.getThreadsByProjectId(id)
  for (const thread of threads) {
    tasksRepo.deleteTasksByThreadId(thread.id)
    messagesRepo.deleteMessagesByThreadId(thread.id)
    threadsRepo.deleteThread(thread.id)
  }

  // Now delete the project
  const stmt = db.prepare('DELETE FROM projects WHERE id = ?')
  stmt.run(id)
}

export function assignPort(projectId: string): number {
  const db = getDatabase()
  const usedPorts = db.prepare(
    'SELECT assigned_port FROM projects WHERE assigned_port IS NOT NULL'
  ).all() as { assigned_port: number }[]
  const usedSet = new Set(usedPorts.map(r => r.assigned_port))

  let port = 10000
  while (usedSet.has(port) && port < 20000) {
    port++
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE projects SET assigned_port = ?, updated_at = ? WHERE id = ?')
    .run(port, now, projectId)
  return port
}

export function getAssignedPort(projectId: string): number | null {
  const db = getDatabase()
  const row = db.prepare('SELECT assigned_port FROM projects WHERE id = ?').get(projectId) as { assigned_port: number | null } | undefined
  return row?.assigned_port ?? null
}
