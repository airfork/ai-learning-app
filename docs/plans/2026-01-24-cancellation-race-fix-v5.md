# Cancellation Race Condition Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Prevent cancellation from being lost during planning phase and before finalization.

**Architecture:** Add cancellation status checks at two critical points: (1) after planning completes before starting task processing, and (2) at the start of finalization before writing any files or updating status.

**Tech Stack:** TypeScript, Electron

---

## Context

The `generation-service.ts` file has two race conditions where cancellation can be lost:

1. **During planning (lines 185-189):** After `runPlanner` successfully creates tasks from the plan, it unconditionally sets thread status to `generating` and calls `processNextTask`. If a user cancelled during the planning phase, this overwrites the `cancelled` status.

2. **Before finalization (lines 404-447):** The `finalizeProject` method doesn't check for cancelled status before writing the LESSON.md file and marking the thread as complete. A cancel between the loop check in `processNextTask` and `finalizeProject` completing will still result in a completed thread.

---

### Task 1: Add cancellation check after planning completes

**Files:**
- Modify: `electron/services/generation-service.ts:185-189`

**Step 1: Read the current code to confirm exact state**

The current code at lines 185-189:
```typescript
      // Update thread status and start generation
      threadsRepo.updateThreadStatus(threadId, 'generating')

      // Start processing tasks
      this.processNextTask(threadId, projectPath)
```

**Step 2: Add cancellation check before updating status**

Replace lines 185-189 with:
```typescript
      // Check if thread was cancelled during planning
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        // Planning completed but thread was cancelled - don't start generation
        return
      }

      // Update thread status and start generation
      threadsRepo.updateThreadStatus(threadId, 'generating')

      // Start processing tasks
      this.processNextTask(threadId, projectPath)
```

**Step 3: Verify the change compiles**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run type-check` (or equivalent TypeScript check command)
Expected: No type errors

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: check for cancellation after planning before starting generation"
```

---

### Task 2: Add cancellation check at start of finalization

**Files:**
- Modify: `electron/services/generation-service.ts:404-406`

**Step 1: Read the current code to confirm exact state**

The current code at lines 404-406:
```typescript
  private async finalizeProject(threadId: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread || !thread.projectId) return
```

**Step 2: Add cancellation check after getting thread**

Replace lines 404-406 with:
```typescript
  private async finalizeProject(threadId: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread || !thread.projectId) return

    // Check if thread was cancelled before finalization
    if (thread.status === 'cancelled') {
      return
    }
```

**Step 3: Verify the change compiles**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run type-check`
Expected: No type errors

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: check for cancellation at start of finalization"
```

---

### Task 3: Add cancellation check after lesson generation in finalizeProject

**Files:**
- Modify: `electron/services/generation-service.ts:419-438`

**Step 1: Understand the issue**

Even with the check at the start of `finalizeProject`, a race can still occur. The `spawnClaude` call on line 420 can take time. If the user cancels while `spawnClaude` is running, we should not write the lesson file or mark as complete.

**Step 2: Add cancellation check after spawnClaude returns**

The current code at lines 419-438:
```typescript
    try {
      const output = await this.spawnClaude(threadId, lessonPrompt, projectPath)

      const lessonPath = path.join(projectPath, 'LESSON.md')
      try {
        fs.writeFileSync(lessonPath, output.trim(), 'utf-8')
      } catch (error) {
        throw new Error(`Failed to write file ${lessonPath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }

      if (fs.existsSync(lessonPath)) {
        projectsRepo.updateProject(thread.projectId, {
          lessonFile: lessonPath,
          status: 'complete'
        })
      }

      threadsRepo.updateThreadStatus(threadId, 'complete')

      this.emit('event', { type: 'complete', threadId } as GenerationEvent)
```

Replace with:
```typescript
    try {
      const output = await this.spawnClaude(threadId, lessonPrompt, projectPath)

      // Check if thread was cancelled during lesson generation
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        return
      }

      const lessonPath = path.join(projectPath, 'LESSON.md')
      try {
        fs.writeFileSync(lessonPath, output.trim(), 'utf-8')
      } catch (error) {
        throw new Error(`Failed to write file ${lessonPath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }

      if (fs.existsSync(lessonPath)) {
        projectsRepo.updateProject(thread.projectId, {
          lessonFile: lessonPath,
          status: 'complete'
        })
      }

      threadsRepo.updateThreadStatus(threadId, 'complete')

      this.emit('event', { type: 'complete', threadId } as GenerationEvent)
```

**Step 3: Verify the change compiles**

Run: `cd /Users/tunji/code/ai-learning-platform && npm run type-check`
Expected: No type errors

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: check for cancellation after lesson generation before writing"
```

---

### Task 4: Update review document to mark issues as addressed

**Files:**
- Modify: `docs/review-2026-01-24.md`

**Step 1: Move the two high-severity findings to the "Previously reported issues now addressed" section**

Add to the "Previously reported issues now addressed" section:
```markdown
- Cancellation during planning now checked before starting task processing. `electron/services/generation-service.ts:185-193`.
- Cancellation before finalization now checked at start of `finalizeProject` and after lesson generation. `electron/services/generation-service.ts:407-409`, `electron/services/generation-service.ts:423-426`.
```

Update "High-severity findings" section to:
```markdown
**High-severity findings**
- None found in this pass.
```

**Step 2: Commit**

```bash
git add docs/review-2026-01-24.md
git commit -m "docs: mark cancellation race conditions as addressed in review"
```

---

## Summary

This plan adds three cancellation checks to close the race condition windows:

1. **After planning completes (Task 1):** Check `cancelled` status before setting `generating` and starting tasks
2. **At start of finalization (Task 2):** Early return if already cancelled
3. **After lesson generation (Task 3):** Check again after the async `spawnClaude` call before writing files and updating status

These changes ensure cancellation is respected at all async boundaries in the generation flow.
