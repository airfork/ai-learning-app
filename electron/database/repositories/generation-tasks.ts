import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface GenerationTaskRow {
  id: string
  thread_id: string
  task_type: string
  task_data: string
  dependencies: string
  status: string
  result: string | null
  error: string | null
  iteration: number
  created_at: string
  updated_at: string
}

export interface GenerationTask {
  id: string
  threadId: string
  taskType: string
  taskData: Record<string, unknown>
  dependencies: string[]
  status: 'pending' | 'running' | 'complete' | 'failed' | 'cancelled'
  result: Record<string, unknown> | null
  error: string | null
  iteration: number
  createdAt: string
  updatedAt: string
}

function rowToTask(row: GenerationTaskRow): GenerationTask {
  return {
    id: row.id,
    threadId: row.thread_id,
    taskType: row.task_type,
    taskData: JSON.parse(row.task_data),
    dependencies: JSON.parse(row.dependencies),
    status: row.status as GenerationTask['status'],
    result: row.result ? JSON.parse(row.result) : null,
    error: row.error,
    iteration: row.iteration,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function createTask(data: {
  threadId: string
  taskType: string
  taskData: Record<string, unknown>
  dependencies?: string[]
}): GenerationTask {
  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO generation_tasks (id, thread_id, task_type, task_data, dependencies, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    id,
    data.threadId,
    data.taskType,
    JSON.stringify(data.taskData),
    JSON.stringify(data.dependencies || []),
    now,
    now
  )

  return getTaskById(id)!
}

export function getTaskById(id: string): GenerationTask | null {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM generation_tasks WHERE id = ?').get(id) as GenerationTaskRow | undefined
  return row ? rowToTask(row) : null
}

export function getTasksByThreadId(threadId: string): GenerationTask[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_tasks WHERE thread_id = ? ORDER BY created_at ASC').all(threadId) as GenerationTaskRow[]
  return rows.map(rowToTask)
}

export function getTasksByStatus(status: GenerationTask['status']): GenerationTask[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_tasks WHERE status = ? ORDER BY created_at ASC').all(status) as GenerationTaskRow[]
  return rows.map(rowToTask)
}

export function getPendingTasksByThread(threadId: string): GenerationTask[] {
  const db = getDatabase()
  const rows = db.prepare(`
    SELECT * FROM generation_tasks
    WHERE thread_id = ? AND status = 'pending'
    ORDER BY created_at ASC
  `).all(threadId) as GenerationTaskRow[]
  return rows.map(rowToTask)
}

export function getNextExecutableTask(threadId: string): GenerationTask | null {
  const tasks = getAllExecutableTasks(threadId)
  return tasks.length > 0 ? tasks[0] : null
}

export function getAllExecutableTasks(threadId: string): GenerationTask[] {
  const allTasks = getTasksByThreadId(threadId)

  // Find completed task IDs
  const completedIds = new Set(
    allTasks
      .filter(t => t.status === 'complete')
      .map(t => t.id)
  )

  // Find all pending tasks with all dependencies satisfied
  const executableTasks: GenerationTask[] = []
  for (const task of allTasks) {
    if (task.status !== 'pending') continue

    const dependenciesSatisfied = task.dependencies.every(depId => completedIds.has(depId))
    if (dependenciesSatisfied) {
      executableTasks.push(task)
    }
  }

  return executableTasks
}

export function getRunningTasks(): GenerationTask[] {
  const db = getDatabase()
  const rows = db.prepare(`SELECT * FROM generation_tasks WHERE status = 'running' ORDER BY created_at ASC`).all() as GenerationTaskRow[]
  return rows.map(rowToTask)
}

export function updateTaskStatus(id: string, status: GenerationTask['status']): GenerationTask | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_tasks SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
  return getTaskById(id)
}

export function updateTaskResult(id: string, result: Record<string, unknown>): GenerationTask | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_tasks SET result = ?, status = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(result),
    'complete',
    now,
    id
  )
  return getTaskById(id)
}

export function updateTaskError(id: string, error: string): GenerationTask | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_tasks SET error = ?, status = ?, updated_at = ? WHERE id = ?').run(
    error,
    'failed',
    now,
    id
  )
  return getTaskById(id)
}

export function incrementTaskIteration(id: string): GenerationTask | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE generation_tasks SET iteration = iteration + 1, status = ?, updated_at = ? WHERE id = ?').run('pending', now, id)
  return getTaskById(id)
}

export function resetTaskForRetry(id: string): GenerationTask | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE generation_tasks
    SET status = 'pending', error = NULL, iteration = iteration + 1, updated_at = ?
    WHERE id = ?
  `).run(now, id)
  return getTaskById(id)
}

export function deleteTasksByThreadId(threadId: string): number {
  const db = getDatabase()
  const stmt = db.prepare('DELETE FROM generation_tasks WHERE thread_id = ?')
  const result = stmt.run(threadId)
  return result.changes
}

export function areAllTasksComplete(threadId: string): boolean {
  const db = getDatabase()
  const count = db.prepare(`
    SELECT COUNT(*) as count FROM generation_tasks
    WHERE thread_id = ? AND status NOT IN ('complete', 'cancelled')
  `).get(threadId) as { count: number }
  return count.count === 0
}

export function hasFailedTasks(threadId: string): boolean {
  const db = getDatabase()
  const count = db.prepare(`
    SELECT COUNT(*) as count FROM generation_tasks
    WHERE thread_id = ? AND status = 'failed'
  `).get(threadId) as { count: number }
  return count.count > 0
}

export function updateTaskDependencies(taskId: string, dependencies: string[]): void {
  const db = getDatabase()
  const stmt = db.prepare('UPDATE generation_tasks SET dependencies = ? WHERE id = ?')
  stmt.run(JSON.stringify(dependencies), taskId)
}
