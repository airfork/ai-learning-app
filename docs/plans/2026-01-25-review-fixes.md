# Code Review Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the 2 high-severity, 1 medium-severity, and 1 observation from the 2026-01-26 code review.

**Architecture:** Update areAllTasksComplete to exclude cancelled tasks, find Claude via PATH dynamically, add path validation to deleteProjectWithFiles, and sanitize CodeViewer HTML with DOMPurify.

**Tech Stack:** Node.js child_process (execSync for `which`), DOMPurify (already installed), better-sqlite3

---

## Issues Summary

| Severity | Issue | File(s) |
|----------|-------|---------|
| High | Cancelled tasks block thread completion | `generation-tasks.ts`, `generation-service.ts` |
| High | Hard-coded Claude path | `generation-service.ts` |
| Medium | No path validation in deleteProjectWithFiles | `database-handlers.ts` |
| Low | No HTML sanitization in CodeViewer | `CodeViewer.tsx` |

---

## Task 1: Fix areAllTasksComplete to Exclude Cancelled Tasks

**Files:**
- Modify: `electron/database/repositories/generation-tasks.ts:188-195`

**Problem:** `areAllTasksComplete` checks `status != 'complete'`, which means cancelled tasks count as incomplete. After replanning, old cancelled tasks prevent the thread from ever completing.

**Step 1: Update the SQL query**

Change the query to exclude both 'complete' AND 'cancelled' statuses:

```typescript
export function areAllTasksComplete(threadId: string): boolean {
  const db = getDatabase()
  const count = db.prepare(`
    SELECT COUNT(*) as count FROM generation_tasks
    WHERE thread_id = ? AND status NOT IN ('complete', 'cancelled')
  `).get(threadId) as { count: number }
  return count.count === 0
}
```

**Step 2: Verify the fix**

The query now returns true when all tasks are either 'complete' or 'cancelled'.

---

## Task 2: Find Claude Binary via PATH

**Files:**
- Modify: `electron/services/generation-service.ts:527-538`

**Problem:** Hard-coded path `~/.local/bin/claude` fails if Claude is installed elsewhere.

**Step 1: Add helper function to find Claude**

Add this function near the top of the file (after imports):

```typescript
import { execSync } from 'child_process'

function findClaudeBinary(): string {
  // Try common locations first
  const commonPaths = [
    `${process.env.HOME}/.local/bin/claude`,
    '/usr/local/bin/claude',
    '/opt/homebrew/bin/claude',
  ]

  for (const p of commonPaths) {
    if (fs.existsSync(p)) {
      return p
    }
  }

  // Fall back to `which` command to find in PATH
  try {
    const result = execSync('which claude', { encoding: 'utf-8' }).trim()
    if (result) {
      return result
    }
  } catch {
    // which failed, claude not in PATH
  }

  // Default fallback (will fail with clear error if not found)
  return 'claude'
}
```

**Step 2: Use the helper in spawnClaude**

Replace the hard-coded path:

```typescript
// Before
const claudePath = `${process.env.HOME}/.local/bin/claude`

// After
const claudePath = findClaudeBinary()
```

---

## Task 3: Add Path Validation to deleteProjectWithFiles

**Files:**
- Modify: `electron/ipc/database-handlers.ts:14-33`

**Problem:** No validation that project.path is safe to delete. Could delete arbitrary paths if DB is tampered.

**Step 1: Add path validation helper**

Add at the top of the file:

```typescript
import path from 'path'
import os from 'os'

function isPathSafeToDelete(projectPath: string): boolean {
  // Normalize the path
  const normalizedPath = path.resolve(projectPath)

  // Get user's home directory
  const homeDir = os.homedir()

  // List of dangerous paths that should NEVER be deleted
  const dangerousPaths = [
    '/',
    homeDir,
    path.join(homeDir, 'Documents'),
    path.join(homeDir, 'Desktop'),
    path.join(homeDir, 'Downloads'),
    '/usr',
    '/etc',
    '/var',
    '/bin',
    '/sbin',
    '/System',
    '/Applications',
    '/Library',
  ]

  // Check if path is exactly a dangerous path
  if (dangerousPaths.includes(normalizedPath)) {
    return false
  }

  // Path must be under home directory (basic sandboxing)
  if (!normalizedPath.startsWith(homeDir + path.sep)) {
    return false
  }

  // Path must be at least 3 levels deep from home to prevent accidents
  // e.g., /Users/name/projects/my-project is OK
  // e.g., /Users/name/projects is NOT OK
  const relativePath = path.relative(homeDir, normalizedPath)
  const depth = relativePath.split(path.sep).filter(Boolean).length
  if (depth < 2) {
    return false
  }

  return true
}
```

**Step 2: Update deleteWithFiles handler to use validation and be async**

```typescript
ipcMain.handle('db:projects:deleteWithFiles', async (_, id: string, deleteFiles: boolean) => {
  const project = projectsRepo.getProjectById(id)
  if (!project) return { success: false, error: 'Project not found' }

  // Delete from database first
  projectsRepo.deleteProject(id)

  // Optionally delete filesystem
  if (deleteFiles && project.path) {
    // Validate path before deletion
    if (!isPathSafeToDelete(project.path)) {
      console.error(`[deleteWithFiles] Refusing to delete unsafe path: ${project.path}`)
      return {
        success: true,
        filesDeleted: false,
        error: 'Path failed safety validation'
      }
    }

    try {
      // Use async fs.rm instead of sync rmSync
      await fs.promises.rm(project.path, { recursive: true, force: true })
      return { success: true, filesDeleted: true }
    } catch (error) {
      // DB deleted but files couldn't be removed
      return {
        success: true,
        filesDeleted: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  return { success: true, filesDeleted: false }
})
```

---

## Task 4: Sanitize CodeViewer HTML with DOMPurify

**Files:**
- Modify: `src/components/CodeViewer.tsx:1-3, 77-81`

**Problem:** Using `dangerouslySetInnerHTML` without sanitization. While Shiki output is safe, defense-in-depth is good practice.

**Step 1: Import DOMPurify**

```typescript
import DOMPurify from 'dompurify'
```

**Step 2: Sanitize before rendering**

```typescript
// Before
dangerouslySetInnerHTML={{ __html: highlightedHtml }}

// After
dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(highlightedHtml) }}
```

---

## Verification

1. **Cancelled tasks fix:**
   - Create a thread, let it generate tasks
   - Send user guidance mid-generation (triggers replan)
   - Verify old tasks are cancelled and new tasks are created
   - Let new tasks complete
   - Verify thread reaches 'complete' status

2. **Claude path fix:**
   - Check that Claude is found regardless of install location
   - Test: `which claude` should match what the app uses

3. **Delete path validation:**
   - Try to delete a project - should work
   - (Manual test) Temporarily set project.path to "/" in DB - should refuse

4. **CodeViewer sanitization:**
   - Open a file in CodeViewer
   - Verify syntax highlighting still works
   - Check console for no DOMPurify warnings

---

## Files Changed Summary

| File | Changes |
|------|---------|
| `electron/database/repositories/generation-tasks.ts` | Update areAllTasksComplete SQL |
| `electron/services/generation-service.ts` | Add findClaudeBinary helper, use it |
| `electron/ipc/database-handlers.ts` | Add isPathSafeToDelete, use async rm |
| `src/components/CodeViewer.tsx` | Add DOMPurify sanitization |
