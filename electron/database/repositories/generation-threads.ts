import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface GenerationThreadRow {
  id: string
  project_id: string | null
  user_prompt: string
  status: string
  plan: string | null
  current_task_id: string | null
  iteration_count: number
  quality_score: number | null
  created_at: string
  updated_at: string
}

export interface GenerationThread {
  id: string
  projectId: string | null
  userPrompt: string
  status: 'planning' | 'generating' | 'verifying' | 'reviewing' | 'complete' | 'needs_review' | 'error' | 'cancelled'
  plan: string | null
  currentTaskId: string | null
  iterationCount: number
  qualityScore: number | null
  createdAt: string
  updatedAt: string
}

function rowToThread(row: GenerationThreadRow): GenerationThread {
  return {
    id: row.id,
    projectId: row.project_id,
    userPrompt: row.user_prompt,
    status: row.status as GenerationThread['status'],
    plan: row.plan,
    currentTaskId: row.current_task_id,
    iterationCount: row.iteration_count,
    qualityScore: row.quality_score,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function createThread(userPrompt: string, projectId?: string): GenerationThread {
  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO generation_threads (id, project_id, user_prompt, status, created_at, updated_at)
    VALUES (?, ?, ?, 'planning', ?, ?)
  `).run(id, projectId ?? null, userPrompt, now, now)

  return getThreadById(id)!
}

export function getThreadById(id: string): GenerationThread | null {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM generation_threads WHERE id = ?').get(id) as GenerationThreadRow | undefined
  return row ? rowToThread(row) : null
}

export function getAllThreads(): GenerationThread[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_threads ORDER BY created_at DESC').all() as GenerationThreadRow[]
  return rows.map(rowToThread)
}

export function getThreadsByStatus(status: GenerationThread['status']): GenerationThread[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_threads WHERE status = ? ORDER BY created_at DESC').all(status) as GenerationThreadRow[]
  return rows.map(rowToThread)
}

export function getActiveThreads(): GenerationThread[] {
  const db = getDatabase()
  const rows = db.prepare(`
    SELECT * FROM generation_threads
    WHERE status IN ('planning', 'generating', 'reviewing')
    ORDER BY created_at DESC
  `).all() as GenerationThreadRow[]
  return rows.map(rowToThread)
}

export function updateThreadStatus(id: string, status: GenerationThread['status']): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
  return getThreadById(id)
}

export function updateThreadPlan(id: string, plan: string): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET plan = ?, updated_at = ? WHERE id = ?').run(plan, now, id)
  return getThreadById(id)
}

export function updateThreadCurrentTask(id: string, taskId: string | null): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET current_task_id = ?, updated_at = ? WHERE id = ?').run(taskId, now, id)
  return getThreadById(id)
}

export function updateThreadProjectId(id: string, projectId: string): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET project_id = ?, updated_at = ? WHERE id = ?').run(projectId, now, id)
  return getThreadById(id)
}

export function incrementThreadIteration(id: string): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET iteration_count = iteration_count + 1, updated_at = ? WHERE id = ?').run(now, id)
  return getThreadById(id)
}

export function updateThreadQualityScore(id: string, score: number): GenerationThread | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_threads SET quality_score = ?, updated_at = ? WHERE id = ?').run(score, now, id)
  return getThreadById(id)
}

export function getThreadsByProjectId(projectId: string): GenerationThread[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_threads WHERE project_id = ?').all(projectId) as GenerationThreadRow[]
  return rows.map(rowToThread)
}

export function deleteThread(id: string): void {
  const db = getDatabase()
  db.prepare('DELETE FROM generation_threads WHERE id = ?').run(id)
}
