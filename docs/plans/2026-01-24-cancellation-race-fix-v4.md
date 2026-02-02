# Plan: Fix Cancellation Override in Planner/Finalizer Error Handlers

## Problem

The code review (2026-01-24) identified a high-severity issue:
> Cancellation can still be overridden during planner/finalizer failures. If `cancelGeneration` is invoked while the planner or final lesson generation is running, their error handlers unconditionally set the thread to `error`, overwriting `cancelled`.

Affected locations:
- `electron/services/generation-service.ts:191-199` (runPlanner catch block)
- `electron/services/generation-service.ts:424-426` (finalizeProject catch block)

## Root Cause

When `cancelGeneration()` is called:
1. It kills the active process
2. Sets thread status to `cancelled`

But if the killed process throws an error, the catch blocks in `runPlanner` and `finalizeProject` unconditionally set status to `error`, overwriting `cancelled`.

## Solution

Apply the same fix pattern already used elsewhere in the codebase:
- Check current thread status before updating to `error`
- If status is `cancelled`, preserve it

### Existing Pattern (line 215-218)
```typescript
const currentThread = threadsRepo.getThreadById(threadId)
if (currentThread?.status !== 'cancelled') {
  threadsRepo.updateThreadStatus(threadId, 'error')
}
```

## Changes Required

### 1. Fix `runPlanner` catch block (lines 191-199)

**Before:**
```typescript
} catch (error) {
  const errorMessage = error instanceof Error ? error.message : 'Unknown error'
  threadsRepo.updateThreadStatus(threadId, 'error')
  this.emit('event', {
    type: 'error',
    threadId,
    message: errorMessage
  } as GenerationEvent)
}
```

**After:**
```typescript
} catch (error) {
  const errorMessage = error instanceof Error ? error.message : 'Unknown error'
  // Don't overwrite cancelled status - it takes precedence over error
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
```

### 2. Fix `finalizeProject` catch block (lines 424-426)

**Before:**
```typescript
} catch (error) {
  threadsRepo.updateThreadStatus(threadId, 'error')
}
```

**After:**
```typescript
} catch (error) {
  // Don't overwrite cancelled status - it takes precedence over error
  const currentThread = threadsRepo.getThreadById(threadId)
  if (currentThread?.status !== 'cancelled') {
    threadsRepo.updateThreadStatus(threadId, 'error')
  }
}
```

## Testing

After making changes:
1. Build: `npm run build:main`
2. Verify the changes preserve cancelled status in the error handlers

## Checklist

- [x] Fix runPlanner catch block
- [x] Fix finalizeProject catch block
- [x] Build and verify no TypeScript errors

---

## Phase 2: Fix Success Path Race Condition

### Problem (Medium-severity, identified in follow-up review)

Cancelled tasks can still be overwritten to `complete` on the success path. If a task finishes after `cancelGeneration` has marked it cancelled, `updateTaskResult` will flip it to complete without a cancelled guard.

Affected location: `electron/services/generation-service.ts:246-255`

### Fix

Add cancelled guard before updating task result on success:

**Before:**
```typescript
try {
  await this.executeTask(threadId, nextTask, projectPath)

  tasksRepo.updateTaskResult(nextTask.id, { completed: true })

  this.emit('event', {
    type: 'task_complete',
    threadId,
    taskId: nextTask.id
  } as GenerationEvent)

} catch (error) {
```

**After:**
```typescript
try {
  await this.executeTask(threadId, nextTask, projectPath)

  // Check if task was cancelled during execution - don't overwrite cancelled status
  const currentTask = tasksRepo.getTaskById(nextTask.id)
  if (currentTask?.status === 'cancelled') {
    continue
  }

  tasksRepo.updateTaskResult(nextTask.id, { completed: true })

  this.emit('event', {
    type: 'task_complete',
    threadId,
    taskId: nextTask.id
  } as GenerationEvent)

} catch (error) {
```

### Phase 2 Checklist

- [x] Fix task success path to check for cancelled status
- [x] Build and verify no TypeScript errors

---

## Phase 3: Short-circuit Loop on Cancelled Thread

### Problem (Medium-severity, identified in follow-up review)

The `processNextTask` loop can continue executing tasks after cancellation because it doesn't check thread status at the start of each iteration. If cancel happens between task completions, additional tasks may execute.

Affected location: `electron/services/generation-service.ts:210-212`

### Fix

Add short-circuit check at the start of the while loop:

**Before:**
```typescript
while (true) {
  const nextTask = tasksRepo.getNextExecutableTask(threadId)
```

**After:**
```typescript
while (true) {
  // Short-circuit if thread was cancelled
  const thread = threadsRepo.getThreadById(threadId)
  if (thread?.status === 'cancelled') {
    break
  }

  const nextTask = tasksRepo.getNextExecutableTask(threadId)
```

### Phase 3 Checklist

- [x] Add cancelled thread check at start of processNextTask loop
- [x] Build and verify no TypeScript errors
