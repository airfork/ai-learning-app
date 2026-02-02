# Cancelled Status Race Condition Fix

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Prevent cancelled tasks from being overwritten as `failed` when cancellation occurs during task execution.

**Architecture:** Add a guard check before updating task status to `failed`. When a task execution fails (catch block), first check if the task has already been marked as `cancelled`. If so, skip the `updateTaskError` call to preserve the cancellation status. This is a minimal, targeted fix.

**Tech Stack:** TypeScript, Electron, better-sqlite3

---

## Problem Analysis

**Race condition scenario:**
1. Task is `running`
2. User cancels → `cancelGeneration()` sets task to `cancelled`
3. Running task's promise rejects (due to SIGTERM)
4. Catch block calls `updateTaskError()` → overwrites `cancelled` with `failed`
5. Inconsistent state: thread is `cancelled` but task shows `failed`

**Fix locations:**
- `electron/services/generation-service.ts:250-260` - Main catch block in `processNextTask`
- `electron/services/generation-service.ts:224-226` - Iteration limit check (needs same guard)

---

### Task 1: Guard the Main Catch Block

**Files:**
- Modify: `electron/services/generation-service.ts:250-260`

**Step 1: Read current task status before updating to failed**

In the catch block at line 250-260, before calling `updateTaskError`, check if the task is already cancelled.

```typescript
      } catch (error) {
        // Check if task was cancelled during execution - don't overwrite cancelled status
        const currentTask = tasksRepo.getTaskById(nextTask.id)
        if (currentTask?.status === 'cancelled') {
          // Task was cancelled while running - preserve cancelled status
          continue
        }

        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        tasksRepo.updateTaskError(nextTask.id, errorMessage)

        this.emit('event', {
          type: 'task_failed',
          threadId,
          taskId: nextTask.id,
          message: errorMessage
        } as GenerationEvent)
      }
```

**Step 2: Verify the change compiles**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run build`
Expected: Build succeeds with no TypeScript errors

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: preserve cancelled status in task catch block

When a task is cancelled during execution, the SIGTERM causes the
promise to reject. The catch block was overwriting the 'cancelled'
status with 'failed'. Now we check if the task was already cancelled
before marking it as failed.

Fixes: review finding about cancelled tasks becoming failed

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 2: Guard the Iteration Limit Check

**Files:**
- Modify: `electron/services/generation-service.ts:223-227`

**Step 1: Add cancelled check to iteration limit path**

The iteration limit check at line 224-226 also calls `updateTaskError`. Add the same guard.

Current code:
```typescript
      // Check iteration limit
      if (nextTask.iteration >= maxIterations) {
        tasksRepo.updateTaskError(nextTask.id, `Exceeded max iterations (${maxIterations})`)
        continue
      }
```

New code:
```typescript
      // Check iteration limit - but don't overwrite cancelled status
      if (nextTask.iteration >= maxIterations) {
        const freshTask = tasksRepo.getTaskById(nextTask.id)
        if (freshTask?.status !== 'cancelled') {
          tasksRepo.updateTaskError(nextTask.id, `Exceeded max iterations (${maxIterations})`)
        }
        continue
      }
```

**Step 2: Verify the change compiles**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run build`
Expected: Build succeeds with no TypeScript errors

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: preserve cancelled status in iteration limit check

Apply the same cancelled-status guard to the iteration limit check
that marks tasks as failed when they exceed max iterations.

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 3: Manual Verification

**Step 1: Start the app**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run dev`

**Step 2: Create a test generation and cancel it**

1. Start a generation with multiple tasks
2. While a task is running (status shows 'running'), cancel the generation
3. Verify the task shows 'cancelled' not 'failed'
4. Verify the thread shows 'cancelled'

**Step 3: Document verification**

Add a note to the review file that this issue has been addressed.

---

## Summary

This is a minimal 2-commit fix:
1. Guard the main catch block to check for cancelled status before marking as failed
2. Guard the iteration limit check with the same pattern

The fix preserves existing behavior for non-cancelled tasks while preventing the race condition that overwrites cancellation status.
