# Code Review 2026-01-27 Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix critical, high, and medium severity issues from the 2026-01-27 code review to improve process management, race condition handling, and security.

**Architecture:** Add detached process spawning for reattachment, implement proper cancellation flags to prevent race conditions, add path validation to filesystem APIs, and fix resource cleanup on deletion.

**Tech Stack:** Node.js child_process (detached mode), better-sqlite3, Electron IPC

---

## Issues Summary

| Severity | Issue | Task |
|----------|-------|------|
| 5 (Critical) | Process reattachment impossible - not spawned detached | Task 1 |
| 4 (High) | Replan races with generation loop | Task 2 |
| 4 (High) | Replan leaves failed tasks causing error status | Task 3 |
| 4 (High) | Deleting thread/project doesn't cancel generation | Task 4 |
| 3 (Medium) | Filesystem APIs allow arbitrary path access | Task 5 |
| 3 (Medium) | Chat CLI risks E2BIG, unvalidated cwd | Task 6 |
| 3 (Medium) | Project deletion leaves orphaned threads | Task 7 |
| 2 (Low) | Process spawn assumes PID exists | Task 8 |
| 2 (Low) | Running page holds invalid selected tab | Task 9 |

---

## Task 1: Enable Detached Process Spawning for Reattachment

**Files:**
- Modify: `electron/services/process-manager.ts:30-34`

**Problem:** Child processes terminate when Electron exits because they're not spawned with `detached: true` and `unref()`.

**Step 1: Update spawn options**

```typescript
// In spawn() method, around line 30
const proc = spawn(command, [], {
  cwd,
  shell: true,
  detached: true,  // ADD: Allow process to survive parent exit
  stdio: ['ignore', 'pipe', 'pipe'],  // CHANGE: stdin to ignore for detached
  env: { ...process.env, FORCE_COLOR: '1' }
})

// ADD: Unref so Electron can exit without waiting
proc.unref()
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 2: Fix Replan Race with Generation Loop

**Files:**
- Modify: `electron/services/generation-service.ts` (multiple locations)

**Problem:** `handleUserGuidance` sets status to 'planning', but `processNextTask` loop only checks for 'cancelled'. The loop can call `finalizeProject` or set 'error' before the new plan starts.

**Step 1: Add 'planning' check to processNextTask loop**

Find the while loop in `processNextTask` (around line 285-290):

```typescript
while (true) {
  // Short-circuit if thread was cancelled OR is replanning
  const thread = threadsRepo.getThreadById(threadId)
  if (!thread || thread.status === 'cancelled' || thread.status === 'planning') {
    debug('processNextTask', 'Exiting loop - thread cancelled or replanning', { status: thread?.status })
    break
  }
  // ... rest of loop
}
```

**Step 2: Add check before finalizeProject**

Around line 294-305, update the completion check:

```typescript
if (!nextTask) {
  // Re-check thread status before finalizing (could have changed to planning)
  const currentThread = threadsRepo.getThreadById(threadId)
  if (currentThread?.status === 'cancelled' || currentThread?.status === 'planning') {
    debug('processNextTask', 'Skipping finalization - thread cancelled or replanning')
    break
  }

  // Check if all tasks are complete
  if (tasksRepo.areAllTasksComplete(threadId)) {
    await this.finalizeProject(threadId, projectPath)
  } else if (tasksRepo.hasFailedTasks(threadId)) {
    // Don't overwrite cancelled/planning status
    if (currentThread?.status !== 'cancelled' && currentThread?.status !== 'planning') {
      threadsRepo.updateThreadStatus(threadId, 'error')
    }
  }
  break
}
```

**Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 3: Clear Failed Tasks on Replan

**Files:**
- Modify: `electron/services/generation-service.ts:692-698`

**Problem:** `handleUserGuidance` only cancels 'running'/'pending' tasks, leaving 'failed' tasks. When new plan completes, `hasFailedTasks` returns true and forces error status.

**Step 1: Update task cancellation to include failed tasks**

In `handleUserGuidance`, around line 692-698:

```typescript
// Mark running/pending/failed tasks as cancelled (clear slate for replan)
const tasks = tasksRepo.getTasksByThreadId(threadId)
debug('handleUserGuidance', 'Cancelling tasks', { taskCount: tasks.length })
for (const task of tasks) {
  if (task.status === 'running' || task.status === 'pending' || task.status === 'failed') {
    tasksRepo.updateTaskStatus(task.id, 'cancelled')
  }
}
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 4: Cancel Generation on Thread/Project Deletion

**Files:**
- Modify: `electron/ipc/generation-handlers.ts:50-55`
- Modify: `electron/ipc/database-handlers.ts` (deleteWithFiles handler)

**Problem:** Deleting a thread or project doesn't cancel active generation, leaving orphaned background work.

**Step 1: Import generationService in generation-handlers**

At the top of `electron/ipc/generation-handlers.ts`, ensure import exists:

```typescript
import { generationService } from '../services/generation-service'
```

**Step 2: Cancel generation before deleting thread**

Update the delete handler around line 50-55:

```typescript
ipcMain.handle('generation:threads:delete', async (_, id: string) => {
  // Cancel any active generation first
  try {
    await generationService.cancelGeneration(id)
  } catch (error) {
    console.error('Error cancelling generation during thread delete:', error)
  }

  // Delete associated tasks and messages
  tasksRepo.deleteTasksByThreadId(id)
  messagesRepo.deleteMessagesByThreadId(id)
  threadsRepo.deleteThread(id)
})
```

**Step 3: Cancel generation before deleting project**

In `electron/ipc/database-handlers.ts`, update deleteWithFiles handler. Add import at top:

```typescript
import { generationService } from '../services/generation-service'
import * as threadsRepo from '../database/repositories/generation-threads'
```

Then update the handler:

```typescript
ipcMain.handle('db:projects:deleteWithFiles', async (_, id: string, deleteFiles: boolean) => {
  const project = projectsRepo.getProjectById(id)
  if (!project) return { success: false, error: 'Project not found' }

  // Cancel any active generations for this project's threads
  const threads = threadsRepo.getThreadsByProjectId(id)
  for (const thread of threads) {
    try {
      await generationService.cancelGeneration(thread.id)
    } catch (error) {
      console.error('Error cancelling generation for thread:', thread.id, error)
    }
  }

  // Delete from database first
  projectsRepo.deleteProject(id)

  // ... rest of existing deletion logic (path validation, fs.rm, etc.)
})
```

**Step 4: Add getThreadsByProjectId if missing**

Check if `threadsRepo.getThreadsByProjectId` exists. If not, add to `electron/database/repositories/generation-threads.ts`:

```typescript
export function getThreadsByProjectId(projectId: string): GenerationThread[] {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM generation_threads WHERE project_id = ?').all(projectId)
  return rows as GenerationThread[]
}
```

**Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 5: Add Path Validation to Filesystem APIs

**Files:**
- Modify: `electron/ipc/filesystem-handlers.ts:63-95`

**Problem:** `fs:getFileTree` and `fs:readFile` accept any path, allowing renderer compromise to read entire filesystem.

**Step 1: Add path validation helper**

At the top of the file, add:

```typescript
import path from 'path'
import os from 'os'

function isPathAllowed(targetPath: string): boolean {
  const normalizedPath = path.resolve(targetPath)
  const homeDir = os.homedir()

  // Must be under home directory
  if (!normalizedPath.startsWith(homeDir + path.sep)) {
    return false
  }

  // Block sensitive directories
  const blockedDirs = [
    path.join(homeDir, '.ssh'),
    path.join(homeDir, '.gnupg'),
    path.join(homeDir, '.aws'),
    path.join(homeDir, '.config'),
    path.join(homeDir, 'Library', 'Keychains'),
  ]

  for (const blocked of blockedDirs) {
    if (normalizedPath.startsWith(blocked)) {
      return false
    }
  }

  return true
}
```

**Step 2: Add validation to getFileTree**

```typescript
ipcMain.handle('fs:getFileTree', (_, dirPath: string) => {
  try {
    if (!isPathAllowed(dirPath)) {
      console.error('[fs:getFileTree] Path not allowed:', dirPath)
      return []
    }
    if (!fs.existsSync(dirPath)) {
      return []
    }
    return buildFileTree(dirPath)
  } catch (error) {
    console.error('Error building file tree:', error)
    return []
  }
})
```

**Step 3: Add validation to readFile**

```typescript
ipcMain.handle('fs:readFile', (_, filePath: string) => {
  try {
    if (!isPathAllowed(filePath)) {
      throw new Error('Path not allowed')
    }
    if (!fs.existsSync(filePath)) {
      throw new Error('File not found')
    }
    return fs.readFileSync(filePath, 'utf-8')
  } catch (error) {
    console.error('Error reading file:', error)
    throw error
  }
})
```

**Step 4: Add validation to fileExists**

```typescript
ipcMain.handle('fs:fileExists', (_, filePath: string) => {
  try {
    if (!isPathAllowed(filePath)) {
      return false
    }
    return fs.existsSync(filePath)
  } catch (error) {
    console.error('Error checking file existence:', error)
    return false
  }
})
```

**Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 6: Fix Chat CLI E2BIG Risk and Validate cwd

**Files:**
- Modify: `electron/services/chat-service.ts:131-140`

**Problem:** Chat passes entire prompt via `-p <prompt>` command line argument which can exceed OS limits. Also uses unvalidated cwd.

**Step 1: Add path validation import and helper**

At top of file:

```typescript
import path from 'path'
import os from 'os'

function isPathAllowed(targetPath: string): boolean {
  const normalizedPath = path.resolve(targetPath)
  const homeDir = os.homedir()
  return normalizedPath.startsWith(homeDir + path.sep)
}
```

**Step 2: Update sendMessage to validate projectPath**

In `sendMessage` method, add validation:

```typescript
async sendMessage(
  projectId: string,
  projectPath: string,
  userMessage: string
): Promise<ChatMessage> {
  // Validate project path
  if (!isPathAllowed(projectPath)) {
    throw new Error('Invalid project path')
  }

  // ... rest of existing code
}
```

**Step 3: Update spawnClaude to use stdin instead of -p flag**

Replace the spawnClaude method:

```typescript
private spawnClaude(prompt: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = ''
    let errorOutput = ''

    // Use stdin instead of -p flag to avoid E2BIG on large prompts
    const proc = spawn('claude', ['--output-format', 'text'], {
      cwd,
      shell: false,
      env: { ...process.env }
    })

    // Write prompt to stdin
    proc.stdin?.write(prompt)
    proc.stdin?.end()

    proc.stdout?.on('data', (data: Buffer) => {
      output += data.toString()
    })

    proc.stderr?.on('data', (data: Buffer) => {
      errorOutput += data.toString()
    })

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(output.trim())
      } else {
        reject(new Error(errorOutput || `Claude exited with code ${code}`))
      }
    })

    proc.on('error', (err) => {
      reject(err)
    })
  })
}
```

**Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 7: Add Foreign Key for Generation Threads to Projects

**Files:**
- Modify: `electron/database/schema.sql:89-102`
- Modify: `electron/database/repositories/projects.ts` (delete function)

**Problem:** No FK from `generation_threads.project_id` to `projects`, leaving orphaned threads.

**Step 1: Update schema.sql**

Note: This requires a migration for existing databases. For new installs, update schema:

```sql
-- Generation threads table (inbox items)
CREATE TABLE IF NOT EXISTS generation_threads (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  user_prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  plan TEXT,
  current_task_id TEXT,
  iteration_count INTEGER DEFAULT 0,
  quality_score REAL,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
);
```

**Step 2: Add thread cleanup to project deletion**

In `electron/database/repositories/projects.ts`, update deleteProject:

```typescript
import * as threadsRepo from './generation-threads'
import * as tasksRepo from './generation-tasks'
import * as messagesRepo from './generation-messages'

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
```

**Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 8: Handle Missing PID on Spawn Failure

**Files:**
- Modify: `electron/services/process-manager.ts:36-44`

**Problem:** `proc.pid!` is asserted immediately; if spawn fails, pid is undefined.

**Step 1: Add PID check after spawn**

```typescript
spawn(projectId: string, command: string, cwd: string): ProcessInfo {
  const id = uuid()
  const startedAt = new Date().toISOString()

  const proc = spawn(command, [], {
    cwd,
    shell: true,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' }
  })

  proc.unref()

  // Check if spawn succeeded
  if (proc.pid === undefined) {
    throw new Error(`Failed to spawn process: ${command}`)
  }

  const info: ProcessInfo = {
    id,
    projectId,
    pid: proc.pid,  // Now safe - we checked above
    command,
    cwd,
    startedAt,
    status: 'running'
  }

  // ... rest of method
}
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Task 9: Reset Selected Tab When Process List Changes

**Files:**
- Modify: `src/pages/Running.tsx:17-31`

**Problem:** `selectedProcessId` isn't reset when processes change, leaving invalid selection.

**Step 1: Update loadProcesses to validate selection**

```typescript
const loadProcesses = useCallback(async () => {
  try {
    const allProcesses = await window.electronAPI.getRunningProcesses()
    setProcesses(allProcesses)

    // Reset selection if current selection is no longer valid
    setSelectedProcessId(current => {
      // If no current selection, select first process
      if (!current && allProcesses.length > 0) {
        return allProcesses[0].id
      }
      // If current selection is still valid, keep it
      if (current && allProcesses.some(p => p.id === current)) {
        return current
      }
      // Otherwise select first available or null
      return allProcesses.length > 0 ? allProcesses[0].id : null
    })
  } catch (error) {
    console.error('Failed to load processes:', error)
  } finally {
    setLoading(false)
  }
}, []) // Remove selectedProcessId from deps - we handle it inside
```

**Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`

---

## Verification

1. **Detached processes (Task 1):** Start a process, quit app, restart - process should still be running
2. **Replan race (Task 2):** Send guidance mid-generation - should not get error status
3. **Failed tasks cleared (Task 3):** Have a failed task, send guidance - new plan should complete normally
4. **Deletion cancels generation (Task 4):** Delete thread during generation - should stop cleanly
5. **Filesystem validation (Task 5):** Try to read `/etc/passwd` via IPC - should be blocked
6. **Chat stdin (Task 6):** Send a very long message - should not fail with E2BIG
7. **Thread cleanup (Task 7):** Delete project - associated threads should be deleted
8. **PID check (Task 8):** Try to spawn invalid command - should throw error, not crash
9. **Tab selection (Task 9):** Stop a process while viewing it - should switch to valid tab

---

## Files Changed Summary

| File | Changes |
|------|---------|
| `electron/services/process-manager.ts` | Detached spawn, PID check |
| `electron/services/generation-service.ts` | Replan race fix, clear failed tasks |
| `electron/ipc/generation-handlers.ts` | Cancel on thread delete |
| `electron/ipc/database-handlers.ts` | Cancel on project delete |
| `electron/ipc/filesystem-handlers.ts` | Path validation |
| `electron/services/chat-service.ts` | Use stdin, validate cwd |
| `electron/database/schema.sql` | FK for threads |
| `electron/database/repositories/projects.ts` | Clean up threads on delete |
| `electron/database/repositories/generation-threads.ts` | Add getThreadsByProjectId |
| `src/pages/Running.tsx` | Reset invalid tab selection |
