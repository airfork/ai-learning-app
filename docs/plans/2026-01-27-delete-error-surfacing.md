# Delete Error Surfacing Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Surface delete-with-files errors to users so they know when file deletion failed.

**Architecture:** Update handleConfirmDelete in Projects.tsx and Inbox.tsx to check the `filesDeleted` and `error` fields from the backend response and show appropriate feedback via toast notifications.

**Tech Stack:** React, sonner (toast library already in use)

---

## Issue Summary

| Severity | Issue | File(s) |
|----------|-------|---------|
| 2 | Delete-with-files errors not surfaced to user | `src/pages/Projects.tsx`, `src/pages/Inbox.tsx` |

**Problem:** When `deleteProjectWithFiles` returns `{ success: true, filesDeleted: false, error: ... }` (e.g., path safety refusal or FS errors), the UI closes the dialog and reloads without informing the user. Users may believe files were deleted when they were not.

**Backend Response Shape:**
```typescript
// Success with file deletion
{ success: true, filesDeleted: true }

// Success but files NOT deleted (with reason)
{ success: true, filesDeleted: false, error: 'Path failed safety validation' }
{ success: true, filesDeleted: false, error: 'ENOENT: no such file or directory' }

// Failure (project not found)
{ success: false, error: 'Project not found' }
```

---

## Task 1: Update Projects.tsx Delete Handler

**Files:**
- Modify: `src/pages/Projects.tsx:85-100`

**Step 1: Import toast from sonner**

Add to imports:
```typescript
import { toast } from 'sonner'
```

**Step 2: Update handleConfirmDelete to check response**

Replace the current `handleConfirmDelete` function:

```typescript
async function handleConfirmDelete() {
  if (!projectToDelete) return

  setDeleting(true)
  try {
    const result = await window.electronAPI.deleteProjectWithFiles(projectToDelete.id, deleteFiles)

    if (!result.success) {
      toast.error('Failed to delete project', {
        description: result.error || 'Unknown error'
      })
      return
    }

    // Check if files were requested but not deleted
    if (deleteFiles && !result.filesDeleted) {
      toast.warning('Project removed but files were not deleted', {
        description: result.error || 'Files could not be deleted from disk',
        duration: 6000
      })
    } else if (deleteFiles && result.filesDeleted) {
      toast.success('Project and files deleted')
    } else {
      toast.success('Project removed from library')
    }

    setDeleteDialogOpen(false)
    setProjectToDelete(null)
    await reload()
  } catch (error) {
    console.error('Failed to delete project:', error)
    toast.error('Failed to delete project', {
      description: error instanceof Error ? error.message : 'Unknown error'
    })
  } finally {
    setDeleting(false)
  }
}
```

**Step 3: Remove the old alert call**

The old code used `alert()` for errors - this is now replaced with toast.

---

## Task 2: Update Inbox.tsx Delete Handler

**Files:**
- Modify: `src/pages/Inbox.tsx:73-92`

**Step 1: Import toast from sonner**

Add to imports:
```typescript
import { toast } from 'sonner'
```

**Step 2: Update handleConfirmDelete to check response**

Replace the current `handleConfirmDelete` function:

```typescript
async function handleConfirmDelete() {
  if (!threadToDelete) return

  setDeleting(true)
  try {
    // If thread has a project and user wants to delete it
    if (threadToDelete.projectId && deleteProject) {
      const result = await window.electronAPI.deleteProjectWithFiles(threadToDelete.projectId, true)

      if (!result.success) {
        toast.error('Failed to delete project', {
          description: result.error || 'Unknown error'
        })
        return
      }

      // Warn if files weren't deleted
      if (!result.filesDeleted) {
        toast.warning('Project removed but files were not deleted', {
          description: result.error || 'Files could not be deleted from disk',
          duration: 6000
        })
      }
    }

    await window.electronAPI.deleteGenerationThread(threadToDelete.id)

    // Only show success toast if we didn't already show a warning
    if (!threadToDelete.projectId || !deleteProject) {
      toast.success('Request deleted')
    } else {
      // Project was deleted - if we got here without warning, it was fully successful
      toast.success('Request and project deleted')
    }

    setDeleteDialogOpen(false)
    setThreadToDelete(null)
    loadThreads()
  } catch (error) {
    console.error('Failed to delete thread:', error)
    toast.error('Failed to delete request', {
      description: error instanceof Error ? error.message : 'Unknown error'
    })
  } finally {
    setDeleting(false)
  }
}
```

---

## Task 3: Define TypeScript Type for Response

**Files:**
- Modify: `src/types/electron.d.ts`

**Step 1: Add type for delete response**

Add this interface:

```typescript
interface DeleteProjectResult {
  success: boolean
  filesDeleted?: boolean
  error?: string
}
```

**Step 2: Update deleteProjectWithFiles return type**

Find the `deleteProjectWithFiles` declaration and update its return type:

```typescript
deleteProjectWithFiles: (id: string, deleteFiles: boolean) => Promise<DeleteProjectResult>
```

---

## Verification

1. **Path safety refusal:**
   - Temporarily modify a project's path in the DB to a dangerous path like `/`
   - Try to delete with "delete files" checked
   - Verify: Warning toast appears saying files were not deleted

2. **Normal deletion:**
   - Delete a project without "delete files" checked
   - Verify: Success toast "Project removed from library"

3. **Full deletion:**
   - Delete a project with "delete files" checked (valid path)
   - Verify: Success toast "Project and files deleted"

4. **Inbox deletion with project:**
   - Delete a thread that has a project, with "delete project files" checked
   - Verify: Appropriate toast based on file deletion result

---

## Files Changed Summary

| File | Changes |
|------|---------|
| `src/pages/Projects.tsx` | Import toast, update handleConfirmDelete |
| `src/pages/Inbox.tsx` | Import toast, update handleConfirmDelete |
| `src/types/electron.d.ts` | Add DeleteProjectResult type |
