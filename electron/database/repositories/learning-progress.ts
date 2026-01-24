import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface LearningProgressRow {
  id: string
  project_id: string
  viewed_at: string | null
  lesson_completed: number
  concepts_exposed: string
  time_spent: number
  chat_history_path: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface LearningProgress {
  id: string
  projectId: string
  viewedAt: string | null
  lessonCompleted: boolean
  conceptsExposed: string[]
  timeSpent: number
  chatHistoryPath: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

function rowToProgress(row: LearningProgressRow): LearningProgress {
  return {
    id: row.id,
    projectId: row.project_id,
    viewedAt: row.viewed_at,
    lessonCompleted: Boolean(row.lesson_completed),
    conceptsExposed: JSON.parse(row.concepts_exposed || '[]'),
    timeSpent: row.time_spent,
    chatHistoryPath: row.chat_history_path,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function getProgressByProjectId(projectId: string): LearningProgress | null {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM learning_progress WHERE project_id = ?').get(projectId) as LearningProgressRow | undefined
  return row ? rowToProgress(row) : null
}

export function getOrCreateProgress(projectId: string): LearningProgress {
  const existing = getProgressByProjectId(projectId)
  if (existing) return existing

  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO learning_progress (id, project_id, viewed_at, lesson_completed, concepts_exposed, time_spent, created_at, updated_at)
    VALUES (?, ?, ?, 0, '[]', 0, ?, ?)
  `).run(id, projectId, now, now, now)

  return getProgressByProjectId(projectId)!
}

export function getAllProgress(): LearningProgress[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM learning_progress ORDER BY viewed_at DESC').all() as LearningProgressRow[]
  return rows.map(rowToProgress)
}

export function getRecentlyViewed(limit: number = 5): LearningProgress[] {
  const db = getDatabase()
  const rows = db.prepare(`
    SELECT * FROM learning_progress
    WHERE viewed_at IS NOT NULL
    ORDER BY viewed_at DESC
    LIMIT ?
  `).all(limit) as LearningProgressRow[]
  return rows.map(rowToProgress)
}

export function recordView(projectId: string): LearningProgress {
  const progress = getOrCreateProgress(projectId)
  const db = getDatabase()
  const now = new Date().toISOString()

  db.prepare('UPDATE learning_progress SET viewed_at = ?, updated_at = ? WHERE id = ?')
    .run(now, now, progress.id)

  return getProgressByProjectId(projectId)!
}

export function addTimeSpent(projectId: string, seconds: number): LearningProgress {
  const progress = getOrCreateProgress(projectId)
  const db = getDatabase()
  const now = new Date().toISOString()

  db.prepare('UPDATE learning_progress SET time_spent = time_spent + ?, updated_at = ? WHERE id = ?')
    .run(seconds, now, progress.id)

  return getProgressByProjectId(projectId)!
}

export function markLessonCompleted(projectId: string, completed: boolean = true): LearningProgress {
  const progress = getOrCreateProgress(projectId)
  const db = getDatabase()
  const now = new Date().toISOString()

  db.prepare('UPDATE learning_progress SET lesson_completed = ?, updated_at = ? WHERE id = ?')
    .run(completed ? 1 : 0, now, progress.id)

  return getProgressByProjectId(projectId)!
}

export function addConceptExposed(projectId: string, concept: string): LearningProgress {
  const progress = getOrCreateProgress(projectId)

  if (!progress.conceptsExposed.includes(concept)) {
    const db = getDatabase()
    const now = new Date().toISOString()
    const newConcepts = [...progress.conceptsExposed, concept]

    db.prepare('UPDATE learning_progress SET concepts_exposed = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(newConcepts), now, progress.id)
  }

  return getProgressByProjectId(projectId)!
}

export function updateNotes(projectId: string, notes: string): LearningProgress {
  const progress = getOrCreateProgress(projectId)
  const db = getDatabase()
  const now = new Date().toISOString()

  db.prepare('UPDATE learning_progress SET notes = ?, updated_at = ? WHERE id = ?')
    .run(notes, now, progress.id)

  return getProgressByProjectId(projectId)!
}

export function getTotalTimeSpent(): number {
  const db = getDatabase()
  const result = db.prepare('SELECT SUM(time_spent) as total FROM learning_progress').get() as { total: number | null }
  return result.total || 0
}

export function getTotalConceptsLearned(): string[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT concepts_exposed FROM learning_progress').all() as { concepts_exposed: string }[]

  const allConcepts = new Set<string>()
  for (const row of rows) {
    const concepts = JSON.parse(row.concepts_exposed || '[]')
    concepts.forEach((c: string) => allConcepts.add(c))
  }

  return Array.from(allConcepts)
}

export function getCompletedLessonsCount(): number {
  const db = getDatabase()
  const result = db.prepare('SELECT COUNT(*) as count FROM learning_progress WHERE lesson_completed = 1').get() as { count: number }
  return result.count
}

export function deleteProgress(projectId: string): void {
  const db = getDatabase()
  db.prepare('DELETE FROM learning_progress WHERE project_id = ?').run(projectId)
}
