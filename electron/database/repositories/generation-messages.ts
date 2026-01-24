import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface GenerationMessageRow {
  id: string
  thread_id: string
  role: string
  content: string
  created_at: string
}

export interface GenerationMessage {
  id: string
  threadId: string
  role: 'user' | 'system'
  content: string
  createdAt: string
}

function rowToMessage(row: GenerationMessageRow): GenerationMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as 'user' | 'system',
    content: row.content,
    createdAt: row.created_at
  }
}

export function createMessage(data: {
  threadId: string
  role: 'user' | 'system'
  content: string
}): GenerationMessage {
  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO generation_messages (id, thread_id, role, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, data.threadId, data.role, data.content, now)

  return getMessageById(id)!
}

export function getMessageById(id: string): GenerationMessage | null {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM generation_messages WHERE id = ?').get(id) as GenerationMessageRow | undefined
  return row ? rowToMessage(row) : null
}

export function getMessagesByThreadId(threadId: string): GenerationMessage[] {
  const db = getDatabase()
  const rows = db.prepare(
    'SELECT * FROM generation_messages WHERE thread_id = ? ORDER BY created_at ASC'
  ).all(threadId) as GenerationMessageRow[]
  return rows.map(rowToMessage)
}

export function getUserMessagesByThreadId(threadId: string): GenerationMessage[] {
  const db = getDatabase()
  const rows = db.prepare(
    "SELECT * FROM generation_messages WHERE thread_id = ? AND role = 'user' ORDER BY created_at ASC"
  ).all(threadId) as GenerationMessageRow[]
  return rows.map(rowToMessage)
}

export function deleteMessagesByThreadId(threadId: string): number {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM generation_messages WHERE thread_id = ?').run(threadId)
  return result.changes
}
