# Generation Thread Chat & Auto-Start Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add auto-start generation on thread creation and chat/guidance functionality that triggers re-planning.

**Architecture:** New `generation_messages` table stores conversation. Thread creation auto-starts generation. User messages cancel current work and trigger re-planning with accumulated context.

**Tech Stack:** SQLite, Electron IPC, React, TypeScript

---

## Task 1: Add generation_messages Database Table

**Files:**
- Modify: `electron/database/schema.sql`
- Modify: `electron/database/db.ts` (if migration needed)

**Step 1: Add table to schema**

Add to `electron/database/schema.sql` after the generation_threads table:

```sql
-- Generation messages table (thread conversation)
CREATE TABLE IF NOT EXISTS generation_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (thread_id) REFERENCES generation_threads(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_generation_messages_thread ON generation_messages(thread_id);
```

**Step 2: Verify schema loads**

Run: `npm run dev` (or however the app starts)
Expected: App starts without database errors

**Step 3: Commit**

```bash
git add electron/database/schema.sql
git commit -m "feat: add generation_messages table for thread chat"
```

---

## Task 2: Create generation-messages Repository

**Files:**
- Create: `electron/database/repositories/generation-messages.ts`

**Step 1: Create the repository file**

```typescript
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
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add electron/database/repositories/generation-messages.ts
git commit -m "feat: add generation-messages repository"
```

---

## Task 3: Add GenerationMessage Type to Frontend

**Files:**
- Modify: `src/types/electron.d.ts`

**Step 1: Add GenerationMessage interface**

Add after the `GenerationTask` interface (around line 56):

```typescript
export interface GenerationMessage {
  id: string
  threadId: string
  role: 'user' | 'system'
  content: string
  createdAt: string
}
```

**Step 2: Add API methods to Window.electronAPI**

Add after the generation control section (around line 158, before `// Chat`):

```typescript
      // Generation messages
      getGenerationMessages: (threadId: string) => Promise<GenerationMessage[]>
      sendGenerationMessage: (threadId: string, content: string) => Promise<{ message: GenerationMessage; replanning: boolean }>
```

**Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors (will fail until we add the actual implementation, that's ok)

**Step 4: Commit**

```bash
git add src/types/electron.d.ts
git commit -m "feat: add GenerationMessage type and API declarations"
```

---

## Task 4: Add IPC Handlers for Messages

**Files:**
- Modify: `electron/ipc/generation-handlers.ts`

**Step 1: Import the messages repository**

Add to imports at top:

```typescript
import * as messagesRepo from '../database/repositories/generation-messages'
```

**Step 2: Add message handlers**

Add before the closing `}` of `registerGenerationHandlers()`:

```typescript
  // Message handlers
  ipcMain.handle('generation:messages:getByThread', async (_, threadId: string) => {
    return messagesRepo.getMessagesByThreadId(threadId)
  })

  ipcMain.handle('generation:messages:send', async (_, threadId: string, content: string) => {
    // Create the user message
    const message = messagesRepo.createMessage({
      threadId,
      role: 'user',
      content
    })

    // Trigger re-planning
    const thread = threadsRepo.getThreadById(threadId)
    if (thread && ['planning', 'generating', 'reviewing'].includes(thread.status)) {
      // Add system message about re-planning
      messagesRepo.createMessage({
        threadId,
        role: 'system',
        content: 'Re-planning with your feedback...'
      })

      // Trigger re-planning in generation service
      generationService.handleUserGuidance(threadId)
    }

    return { message, replanning: thread !== null && ['planning', 'generating', 'reviewing'].includes(thread?.status ?? '') }
  })
```

**Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: Error about `handleUserGuidance` not existing (that's ok, we'll add it next)

**Step 4: Commit**

```bash
git add electron/ipc/generation-handlers.ts
git commit -m "feat: add IPC handlers for generation messages"
```

---

## Task 5: Add handleUserGuidance to Generation Service

**Files:**
- Modify: `electron/services/generation-service.ts`

**Step 1: Import messages repository**

Add to imports at top:

```typescript
import * as messagesRepo from '../database/repositories/generation-messages'
```

**Step 2: Add new event types**

Update the `GenerationEvent` interface (around line 12):

```typescript
export interface GenerationEvent {
  type: 'planning' | 'task_start' | 'task_complete' | 'task_failed' | 'complete' | 'error' | 'cancelled' | 'replanning' | 'plan_updated'
  threadId: string
  taskId?: string
  message?: string
  data?: Record<string, unknown>
}
```

**Step 3: Add handleUserGuidance method**

Add after the `cancelGeneration` method (around line 548):

```typescript
  async handleUserGuidance(threadId: string) {
    // Emit replanning event
    this.emit('event', { type: 'replanning', threadId } as GenerationEvent)

    // Cancel current work
    const proc = this.activeProcesses.get(threadId)
    if (proc) {
      proc.kill('SIGTERM')
      this.activeProcesses.delete(threadId)
    }

    // Mark running/pending tasks as cancelled
    const tasks = tasksRepo.getTasksByThreadId(threadId)
    for (const task of tasks) {
      if (task.status === 'running' || task.status === 'pending') {
        tasksRepo.updateTaskStatus(task.id, 'cancelled')
      }
    }

    // Get thread and project info
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) return

    // Update status to planning
    threadsRepo.updateThreadStatus(threadId, 'planning')

    // Get project path
    let projectPath: string
    if (thread.projectId) {
      const project = projectsRepo.getProjectById(thread.projectId)
      if (project) {
        projectPath = project.path
      } else {
        return // Can't re-plan without project
      }
    } else {
      return // Can't re-plan without project
    }

    // Re-run planner with all context
    await this.runPlannerWithGuidance(threadId, projectPath)
  }

  private async runPlannerWithGuidance(threadId: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) return

    // Get all user messages for context
    const messages = messagesRepo.getUserMessagesByThreadId(threadId)

    // Build guidance context
    const guidanceContext = messages.length > 0
      ? `\n\nUser has provided the following feedback/guidance:\n${messages.map((m, i) => `${i + 1}. ${m.content}`).join('\n')}`
      : ''

    // Check what files already exist
    const existingFiles = this.getExistingFiles(projectPath)
    const existingFilesContext = existingFiles.length > 0
      ? `\n\nThe following files already exist in the project:\n${existingFiles.join('\n')}`
      : ''

    const plannerPrompt = `You are creating a learning project for a student.
The student wants to learn from: "${thread.userPrompt}"
${guidanceContext}
${existingFilesContext}

Create a detailed project plan that includes:
1. Project structure and files to create
2. Key concepts that will be taught
3. Step-by-step implementation tasks

IMPORTANT: Consider the user's feedback when creating the plan. If they've requested specific technologies, patterns, or changes, incorporate those.
${existingFiles.length > 0 ? 'Some files already exist - you can reference them or create new ones as needed.' : ''}

Output your plan as a JSON object with this structure:
{
  "name": "project name",
  "description": "brief description",
  "concepts": ["concept1", "concept2"],
  "tasks": [
    {
      "type": "create_file",
      "data": {
        "path": "relative/path/to/file",
        "description": "what this file does"
      },
      "dependencies": []
    }
  ]
}

Focus on creating a complete, runnable project that teaches the requested concepts.
Keep it simple but educational. Include a README.md and any necessary configuration files.`

    try {
      const output = await this.spawnClaude(threadId, plannerPrompt, projectPath)

      // Parse the plan from output
      const plan = this.extractJsonFromOutput(output) as {
        name?: string
        description?: string
        concepts?: string[]
        tasks?: Array<{
          type: string
          data?: Record<string, unknown>
          dependencies?: number[]
        }>
      } | null

      if (!plan || !plan.tasks || !Array.isArray(plan.tasks)) {
        throw new Error('Failed to parse plan from Claude output')
      }

      // Store the plan
      threadsRepo.updateThreadPlan(threadId, JSON.stringify(plan, null, 2))

      // Create new tasks - first pass: create all tasks
      const taskIdMap = new Map<number, string>()

      for (let i = 0; i < plan.tasks.length; i++) {
        const taskDef = plan.tasks[i]

        const task = tasksRepo.createTask({
          threadId,
          taskType: taskDef.type,
          taskData: taskDef.data || {},
          dependencies: []
        })

        taskIdMap.set(i, task.id)
      }

      // Second pass: update dependencies
      for (let i = 0; i < plan.tasks.length; i++) {
        const taskDef = plan.tasks[i]
        if (taskDef.dependencies && taskDef.dependencies.length > 0) {
          const dependencies = taskDef.dependencies
            .map((depIndex: number) => taskIdMap.get(depIndex))
            .filter((id): id is string => id !== undefined)

          if (dependencies.length > 0) {
            tasksRepo.updateTaskDependencies(taskIdMap.get(i)!, dependencies)
          }
        }
      }

      // Check if cancelled during planning
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        const tasks = tasksRepo.getTasksByThreadId(threadId)
        for (const task of tasks) {
          if (task.status === 'pending') {
            tasksRepo.updateTaskStatus(task.id, 'cancelled')
          }
        }
        return
      }

      // Emit plan updated event
      this.emit('event', { type: 'plan_updated', threadId } as GenerationEvent)

      // Update status and continue
      threadsRepo.updateThreadStatus(threadId, 'generating')
      this.processNextTask(threadId, projectPath)

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        threadsRepo.updateThreadStatus(threadId, 'error')
        this.emit('event', {
          type: 'error',
          threadId,
          message: errorMessage
        } as GenerationEvent)
      }
    }
  }

  private getExistingFiles(projectPath: string): string[] {
    const files: string[] = []

    const walk = (dir: string, prefix: string = '') => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue

          const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
          if (entry.isDirectory()) {
            walk(path.join(dir, entry.name), relativePath)
          } else {
            files.push(relativePath)
          }
        }
      } catch {
        // Ignore read errors
      }
    }

    walk(projectPath)
    return files
  }
```

**Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 5: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "feat: add handleUserGuidance for re-planning on user message"
```

---

## Task 6: Add Preload API for Messages

**Files:**
- Modify: `electron/preload.ts`

**Step 1: Add message API methods**

Add after the generation control section (around line 83, before `// Chat`):

```typescript
  // Generation messages
  getGenerationMessages: (threadId: string) => ipcRenderer.invoke('generation:messages:getByThread', threadId),
  sendGenerationMessage: (threadId: string, content: string) =>
    ipcRenderer.invoke('generation:messages:send', threadId, content),
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add electron/preload.ts
git commit -m "feat: add preload API for generation messages"
```

---

## Task 7: Auto-Start Generation on Thread Creation

**Files:**
- Modify: `electron/ipc/generation-handlers.ts`

**Step 1: Modify the thread creation handler**

Replace the existing `generation:threads:create` handler:

```typescript
  ipcMain.handle('generation:threads:create', async (_, userPrompt: string, projectId?: string) => {
    // Create the thread
    const thread = threadsRepo.createThread(userPrompt, projectId)

    // Auto-start generation (fire and forget - don't await)
    generationService.startGeneration(thread.id).catch(error => {
      console.error('Failed to auto-start generation:', error)
    })

    return thread
  })
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add electron/ipc/generation-handlers.ts
git commit -m "feat: auto-start generation when thread is created"
```

---

## Task 8: Update InboxDetail UI - Remove Start Button

**Files:**
- Modify: `src/pages/InboxDetail.tsx`

**Step 1: Remove the Start Generation button**

Find and delete the entire block (around lines 139-151):

```typescript
          {thread.status === 'planning' && tasks.length === 0 && (
            <Button
              size="sm"
              onClick={handleStartGeneration}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Play className="size-4" />
              )}
              Start Generation
            </Button>
          )}
```

**Step 2: Remove the handleStartGeneration function**

Find and delete (around lines 65-76):

```typescript
  async function handleStartGeneration() {
    if (!id) return
    setActionLoading(true)
    try {
      await window.electronAPI.startGeneration(id)
      loadData()
    } catch (error) {
      console.error('Failed to start generation:', error)
    } finally {
      setActionLoading(false)
    }
  }
```

**Step 3: Remove Play import**

Update the import line to remove `Play`:

```typescript
import { ArrowLeft, CheckCircle, Clock, AlertCircle, Loader2, RefreshCw, Square } from 'lucide-react'
```

**Step 4: Verify app runs**

Run: `npm run dev`
Expected: InboxDetail page loads without "Start Generation" button

**Step 5: Commit**

```bash
git add src/pages/InboxDetail.tsx
git commit -m "feat: remove Start Generation button (now auto-starts)"
```

---

## Task 9: Add Message List and Input to InboxDetail

**Files:**
- Modify: `src/pages/InboxDetail.tsx`

**Step 1: Add imports and state**

Add to imports:

```typescript
import { Textarea } from '@/components/ui/textarea'
import { Send } from 'lucide-react'
import type { GenerationMessage } from '@/types/electron'
```

Add state variables after existing state (around line 24):

```typescript
  const [messages, setMessages] = useState<GenerationMessage[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [sendingMessage, setSendingMessage] = useState(false)
```

**Step 2: Update loadData to fetch messages**

Update the `loadData` function:

```typescript
  const loadData = useCallback(async () => {
    if (!id) return

    try {
      const [threadData, taskData, messageData] = await Promise.all([
        window.electronAPI.getGenerationThread(id),
        window.electronAPI.getGenerationTasks(id),
        window.electronAPI.getGenerationMessages(id)
      ])
      setThread(threadData)
      setTasks(taskData)
      setMessages(messageData)
    } catch (error) {
      console.error('Failed to load thread:', error)
    } finally {
      setLoading(false)
    }
  }, [id])
```

**Step 3: Add send message handler**

Add after `handleCancelGeneration`:

```typescript
  async function handleSendMessage() {
    if (!id || !newMessage.trim()) return

    setSendingMessage(true)
    try {
      await window.electronAPI.sendGenerationMessage(id, newMessage.trim())
      setNewMessage('')
      loadData()
    } catch (error) {
      console.error('Failed to send message:', error)
    } finally {
      setSendingMessage(false)
    }
  }
```

**Step 4: Add message UI section**

Add after the Prompt card (after line 183 `</Card>`), before `{/* Plan (if available) */}`:

```typescript
      {/* Messages */}
      <Card className="mb-6">
        <CardHeader className="py-4">
          <CardTitle className="text-sm">Conversation</CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-4">
          {/* Original prompt as first message */}
          <div className="flex gap-3">
            <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <span className="text-xs">U</span>
            </div>
            <div className="flex-1">
              <p className="text-sm">{thread.userPrompt}</p>
              <p className="text-xs text-muted-foreground mt-1">Original request</p>
            </div>
          </div>

          {/* Additional messages */}
          {messages.map((msg) => (
            <div key={msg.id} className="flex gap-3">
              <div className={`size-6 rounded-full flex items-center justify-center shrink-0 ${
                msg.role === 'user' ? 'bg-primary/10' : 'bg-muted'
              }`}>
                <span className="text-xs">{msg.role === 'user' ? 'U' : 'S'}</span>
              </div>
              <div className="flex-1">
                <p className={`text-sm ${msg.role === 'system' ? 'text-muted-foreground italic' : ''}`}>
                  {msg.content}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {new Date(msg.createdAt).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}

          {/* Message input - only show for active threads */}
          {['planning', 'generating', 'reviewing'].includes(thread.status) && (
            <div className="flex gap-2 pt-2 border-t">
              <Textarea
                placeholder="Add guidance to refine the generation..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="min-h-[60px] resize-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleSendMessage()
                  }
                }}
              />
              <Button
                size="sm"
                onClick={handleSendMessage}
                disabled={sendingMessage || !newMessage.trim()}
                className="self-end"
              >
                {sendingMessage ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </Button>
            </div>
          )}

          {/* Disabled state message */}
          {['complete', 'error', 'cancelled'].includes(thread.status) && (
            <p className="text-xs text-muted-foreground pt-2 border-t">
              Generation {thread.status}. Create a new request to generate another project.
            </p>
          )}
        </CardContent>
      </Card>
```

**Step 5: Verify app runs**

Run: `npm run dev`
Expected: InboxDetail shows message list with input for active threads

**Step 6: Commit**

```bash
git add src/pages/InboxDetail.tsx
git commit -m "feat: add message list and input to InboxDetail page"
```

---

## Task 10: Clean Up Thread Deletion to Include Messages

**Files:**
- Modify: `electron/ipc/generation-handlers.ts`

**Step 1: Update delete handler to also delete messages**

The messages should auto-delete due to CASCADE, but let's be explicit. Update the delete handler:

```typescript
  ipcMain.handle('generation:threads:delete', async (_, id: string) => {
    // Delete associated tasks and messages first
    tasksRepo.deleteTasksByThreadId(id)
    messagesRepo.deleteMessagesByThreadId(id)
    threadsRepo.deleteThread(id)
  })
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add electron/ipc/generation-handlers.ts
git commit -m "fix: delete messages when thread is deleted"
```

---

## Task 11: End-to-End Test

**Manual testing steps:**

1. Start the app: `npm run dev`
2. Go to Inbox page
3. Click "New Project Request"
4. Enter: "A simple counter app in React with increment and decrement buttons"
5. Click "Create Request"
6. **Verify:** Thread appears and immediately starts planning (no "Start Generation" button)
7. Click into the thread detail
8. **Verify:** You see the conversation section with the original prompt
9. While generation is running, type in the message input: "Use TypeScript instead of JavaScript"
10. Press Cmd+Enter or click Send
11. **Verify:**
    - Your message appears in the conversation
    - System message "Re-planning with your feedback..." appears
    - Tasks get cancelled and new tasks appear
    - Generation continues with updated plan
12. Wait for generation to complete
13. **Verify:** Message input is disabled with explanation text

**Step: Final commit**

```bash
git add -A
git commit -m "test: manual verification of generation thread chat feature"
```
