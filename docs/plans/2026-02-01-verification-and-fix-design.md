# Post-Generation Verification & Fix-This Design

## Overview

Two features that ensure generated projects actually work:

1. **Post-generation verification** - After generation finishes, automatically run the project, detect errors, and have Claude fix them (up to 3 attempts).
2. **Fix this button** - When a user manually runs a project and it crashes, a button sends the error output to Claude for diagnosis and repair.

## Post-Generation Verification

### Pipeline Position

After `finalizeProject()` completes (dependencies installed, metadata detected), a new `verifyProject()` step runs. Thread status moves to `'verifying'`.

### Detection Strategy

Spawn the project's `runCommand` via process manager with assigned port. Monitor for up to 15 seconds using two strategies:

1. **Early exit detection**: Process exits with non-zero code within window → failed. Capture all stderr/stdout as error context.
2. **Output pattern matching**: Scan stdout for success signals (`/ready|listening|compiled|started/i`) or failure signals (`/error|failed|EADDRINUSE|Cannot find module/i`). Success pattern match → stop early, mark passed.

If still running after 15 seconds with no error patterns → treat as success. Kill the verification process.

### Fix Loop

On failure, send error output to Claude as a fix prompt. Claude gets error text + project file listing, makes corrections. Verification runs again. Loop up to 3 times.

If all 3 attempts fail, project marked `'complete'` with `verification_status = 'failed'`.

### Implementation

`verifyProject()` method on generation service:

- Uses `processManager.spawn()` with project's runCommand and assigned port (same path as manual runs)
- Accumulates output into buffer (capped at ~50KB)
- Listeners on process manager `output` and `exit` events
- Resolves with `{ passed: boolean, errorOutput: string }`
- Smoke-test process always killed after verification; its process_runs record kept for history

Fix prompt sent to Claude via `spawnClaude()` with project cwd:
```
The project at {path} fails to start. Here is the error output:

{last 200 lines of terminal output}

Diagnose the issue and fix the affected files.
Do not create new files unless absolutely necessary.
```

## Fix This Button

### Trigger

When a user runs a project manually and it crashes, "Fix this" button appears in:

1. **TerminalPanel** (ProjectDetail) - next to Run button when last run crashed
2. **ProjectRunsView** (Running page) - in header when no active run and last run crashed

### Flow

1. Grab last ~200 lines of terminal output from the crashed run's log file
2. Find project's existing generation thread (`generation_thread_id` on project record)
3. Create generation message on thread with error context
4. Create `'fix_error'` generation task - Claude gets error output + file listing
5. Thread status → `'generating'`, inbox shows activity
6. After Claude fixes files, verification runs automatically (same verify step)
7. If verification passes → `'complete'`. If not → retry loop (up to 3).

If no generation thread exists (imported project), create a new thread with system message explaining this is an error fix request.

### Button Behavior

On click: loading state ("Fixing..."). Inbox thread becomes active. User can navigate to inbox to watch or stay put. When fix + verification completes, button resets for re-run.

## Data Model Changes

### Projects table

Add column:
- `verification_status TEXT` - `null` (not verified), `'passed'`, `'failed'`. Set after verification. Reset to `null` when fix task runs.

### Generation threads

Add status value:
- `'verifying'` to existing enum: `planning | generating | reviewing | complete | needs_review | error | cancelled | verifying`

### Generation tasks

New task type:
- `'fix_error'` with `task_data: { errorOutput: string, projectPath: string }`

No new tables.

### Status Flows

**Generation with verification:**
```
planning → generating → verifying → complete
                           ↓
                     fix (generating) → verifying → complete
                           ↓ (after 3 fails)
                        complete (verification_status = 'failed')
```

**Manual "Fix this":**
```
Fix this clicked → generating → verifying → complete (pass or fail)
```

## UI Changes

### Inbox thread detail

Handle `'verifying'` status with "Verifying..." badge and spinner (same treatment as `'generating'`).

### Fix this button

- TerminalPanel: Show when `runningProcess` is null and last run status is `'crashed'`
- ProjectRunsView: Show in header when no active run and latest run is `'crashed'`
- Calls new IPC method `fixProjectErrors(projectId, errorOutput)`

### Verification failure indicator

On project card and ProjectDetail header: if `verification_status === 'failed'`, show yellow warning icon. Clears when fix succeeds or manual run succeeds.
