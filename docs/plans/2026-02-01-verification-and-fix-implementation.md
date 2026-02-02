# Verification & Fix-This Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Auto-verify generated projects actually run, and provide a "Fix this" button when they crash.

**Architecture:** Add a `verifyProject()` step to the generation service that spawns the dev server, monitors for success/failure patterns, and loops through Claude fix attempts. Add `fixProjectErrors()` IPC for manual fix-this flow. Minimal data model changes (one column, one status value, one task type).

**Tech Stack:** Electron IPC, process-manager, generation-service, React (ProjectDetail, TerminalPanel, InboxDetail, Running page)

---

### Task 1: Add verification_status column to projects

**Files:**
- Modify: `electron/database/schema.sql:14` (add column after assigned_port)
- Modify: `electron/database/db.ts` (add migration)
- Modify: `electron/database/repositories/projects.ts:7-90` (add to interfaces, rowToProject, fieldMap)
- Modify: `src/types/database.ts:1-27` (add to Project interface)

**Step 1: Add column to schema**

In `electron/database/schema.sql`, after line 14 (`assigned_port INTEGER,`), add:
```sql
  verification_status TEXT,
```

**Step 2: Add migration in db.ts**

In `electron/database/db.ts`, after the `assigned_port` migration block (after line 36), add:
```typescript
  // Migrate: add verification_status to projects if missing
  const hasVerificationStatus = database.prepare(
    "SELECT COUNT(*) as cnt FROM pragma_table_info('projects') WHERE name='verification_status'"
  ).get() as { cnt: number }
  if (hasVerificationStatus.cnt === 0) {
    database.exec('ALTER TABLE projects ADD COLUMN verification_status TEXT')
  }
```

**Step 3: Add to repository interfaces and mapping**

In `electron/database/repositories/projects.ts`:

Add to `Project` interface (after line 17 `assignedPort`):
```typescript
  verificationStatus: 'passed' | 'failed' | null
```

Add to `DbProjectRow` interface (after line 45 `assigned_port`):
```typescript
  verification_status: string | null
```

Add to `rowToProject()` (after line 74 `assignedPort`):
```typescript
    verificationStatus: (row.verification_status as Project['verificationStatus']) ?? null,
```

Add to `fieldMap` in `updateProject()` (after line 157 `assignedPort`):
```typescript
    verificationStatus: 'verification_status',
```

**Step 4: Add to frontend type**

In `src/types/database.ts`, after line 11 (`assignedPort`):
```typescript
  verificationStatus: 'passed' | 'failed' | null
```

**Step 5: Add 'verifying' to GenerationThread status**

In `src/types/database.ts`, line 62, change status union to:
```typescript
  status: 'planning' | 'generating' | 'verifying' | 'reviewing' | 'complete' | 'needs_review' | 'error' | 'cancelled'
```

In `electron/database/repositories/projects.ts`, line 11, add to Project status (no change needed - verifying is a thread status, not project status).

**Step 6: Commit**

```bash
git add electron/database/schema.sql electron/database/db.ts electron/database/repositories/projects.ts src/types/database.ts
git commit -m "feat: add verification_status column to projects"
```

---

### Task 2: Implement verifyProject() on generation service

**Files:**
- Modify: `electron/services/generation-service.ts:461-544` (add verifyProject method, call from finalizeProject)
- Modify: `electron/ipc/process-handlers.ts` (expose process spawn for verification use)

**Step 1: Add success/failure pattern constants**

At the top of `generation-service.ts` (after imports), add:
```typescript
const VERIFY_SUCCESS_PATTERNS = /ready|listening|compiled|started|running at|available at|server running/i
const VERIFY_FAILURE_PATTERNS = /error|Error:|failed|EADDRINUSE|Cannot find module|ENOENT|SyntaxError|TypeError|ReferenceError|MODULE_NOT_FOUND/i
const VERIFY_TIMEOUT_MS = 15_000
const VERIFY_MAX_ATTEMPTS = 3
const VERIFY_OUTPUT_CAP = 50_000 // bytes
```

**Step 2: Add verifyProject() method**

Add after `installDependencies()` method (after line 580):

```typescript
  private async verifyProject(
    threadId: string,
    projectPath: string,
    projectId: string,
    runCommand: string,
    assignedPort: number | null
  ): Promise<{ passed: boolean; errorOutput: string }> {
    log('verifyProject', 'Starting verification', { threadId, projectId, runCommand })

    // Import processManager - it's in a different module
    const { processManager } = await import('./process-manager')

    const portEnv: Record<string, string> = {}
    let command = runCommand
    if (assignedPort) {
      if (/\b(vite|next)\b/.test(command)) {
        command = `${command} --port ${assignedPort}`
      } else {
        portEnv.PORT = String(assignedPort)
      }
    }

    const info = processManager.spawn(projectId, command, projectPath, portEnv)

    return new Promise((resolve) => {
      let output = ''
      let resolved = false

      function finish(passed: boolean) {
        if (resolved) return
        resolved = true
        // Kill the verification process
        try { processManager.kill(info.id) } catch { /* ignore */ }
        clearTimeout(timer)
        cleanupOutput()
        cleanupExit()
        log('verifyProject', passed ? 'Verification passed' : 'Verification failed', {
          threadId, outputLength: output.length
        })
        resolve({ passed, errorOutput: output.slice(-10000) })
      }

      const cleanupOutput = processManager.on('output', (data: any) => {
        if (data.id !== info.id) return
        if (output.length < VERIFY_OUTPUT_CAP) {
          output += data.data
        }
        // Check for early success
        if (VERIFY_SUCCESS_PATTERNS.test(data.data)) {
          finish(true)
        }
        // Check for failure patterns (only in stderr or if multiple error lines)
        if (data.type === 'stderr' && VERIFY_FAILURE_PATTERNS.test(data.data)) {
          // Wait a beat for more error output to accumulate
          setTimeout(() => { if (!resolved) finish(false) }, 2000)
        }
      })

      const cleanupExit = processManager.on('exit', (data: any) => {
        if (data.id !== info.id) return
        // Non-zero exit = failure
        if (data.code !== 0 && data.code !== null) {
          finish(false)
        } else {
          // Clean exit with code 0 during verification is unusual but treat as pass
          finish(true)
        }
      })

      // Timeout: if still running with no error signals, assume success
      const timer = setTimeout(() => finish(true), VERIFY_TIMEOUT_MS)
    })
  }
```

Note: The `processManager.on()` returns cleanup functions based on current implementation. If it uses EventEmitter, we'll need to use `addListener`/`removeListener` pattern instead. Check and adjust during implementation.

**Step 3: Add fixWithClaude() method**

Add after `verifyProject()`:

```typescript
  private async fixWithClaude(
    threadId: string,
    projectPath: string,
    errorOutput: string
  ): Promise<void> {
    const lastLines = errorOutput.split('\n').slice(-200).join('\n')

    const fixPrompt = `The project at ${projectPath} fails to start. Here is the error output:

\`\`\`
${lastLines}
\`\`\`

Diagnose the issue and fix the affected files. Read the relevant files first to understand the problem, then use the Write tool to fix them. Do not create new files unless absolutely necessary. Focus on fixing the specific error shown above.`

    log('fixWithClaude', 'Sending fix prompt', { threadId, errorLength: lastLines.length })
    await this.spawnClaude(threadId, fixPrompt, projectPath)
  }
```

**Step 4: Integrate into finalizeProject()**

In `finalizeProject()`, replace lines 523-535 (the project update through emit complete) with:

```typescript
      // Update project metadata (but don't set status to complete yet if we need to verify)
      const shouldVerify = Boolean(runCommand)

      projectsRepo.updateProject(thread.projectId, {
        lessonFile: fs.existsSync(lessonPath) ? lessonPath : undefined,
        status: 'complete',
        languages,
        frameworks,
        packageManager,
        runCommand,
        hasTests,
        // Reset verification status for new generation
        verificationStatus: shouldVerify ? undefined : null
      })

      if (shouldVerify) {
        // Run verification loop
        threadsRepo.updateThreadStatus(threadId, 'verifying')
        this.emit('event', { type: 'verifying', threadId } as GenerationEvent)

        let passed = false
        for (let attempt = 0; attempt < VERIFY_MAX_ATTEMPTS; attempt++) {
          const currentThread = threadsRepo.getThreadById(threadId)
          if (currentThread?.status === 'cancelled') return

          const result = await this.verifyProject(
            threadId, projectPath, thread.projectId, runCommand!, assignedPort
          )

          if (result.passed) {
            passed = true
            break
          }

          log('verifyProject', `Attempt ${attempt + 1} failed, fixing...`, { threadId })
          this.emit('event', {
            type: 'verification_fix',
            threadId,
            message: `Fix attempt ${attempt + 1} of ${VERIFY_MAX_ATTEMPTS}`
          } as GenerationEvent)

          await this.fixWithClaude(threadId, projectPath, result.errorOutput)

          // Re-install dependencies in case fix changed package.json
          await this.installDependencies(projectPath)
        }

        projectsRepo.updateProject(thread.projectId, {
          verificationStatus: passed ? 'passed' : 'failed'
        })
      }

      threadsRepo.updateThreadStatus(threadId, 'complete')
      this.emit('event', { type: 'complete', threadId } as GenerationEvent)
```

**Step 5: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "feat: add post-generation verification with fix loop"
```

---

### Task 3: Add fixProjectErrors IPC handler

**Files:**
- Modify: `electron/ipc/generation-handlers.ts` (add fixProjectErrors handler)
- Modify: `electron/services/generation-service.ts` (add public fixProjectErrors method)
- Modify: `electron/preload.ts` (expose IPC bridge)
- Modify: `src/types/electron.d.ts` (add type)

**Step 1: Add fixProjectErrors() public method to generation service**

In `generation-service.ts`, add a new public method:

```typescript
  async fixProjectErrors(projectId: string, errorOutput: string): Promise<void> {
    const project = projectsRepo.getProjectById(projectId)
    if (!project) throw new Error('Project not found')
    if (!project.runCommand) throw new Error('Project has no run command')

    // Find or create generation thread
    let threadId = project.generationThreadId
    if (!threadId) {
      const thread = threadsRepo.createThread({
        userPrompt: `Fix runtime errors for project: ${project.name}`,
        projectId
      })
      threadId = thread.id
      projectsRepo.updateProject(projectId, { generationThreadId: threadId })
    }

    const thread = threadsRepo.getThreadById(threadId)!

    // If thread is already active, don't start another fix
    if (['planning', 'generating', 'verifying'].includes(thread.status)) {
      throw new Error('Generation already in progress for this project')
    }

    // Add error context as a message
    const lastLines = errorOutput.split('\n').slice(-200).join('\n')
    messagesRepo.createMessage({
      threadId,
      role: 'system',
      content: `Runtime error detected:\n\`\`\`\n${lastLines}\n\`\`\``
    })

    // Set thread to generating
    threadsRepo.updateThreadStatus(threadId, 'generating')
    this.emit('event', { type: 'fix_started', threadId } as GenerationEvent)

    // Reset verification status
    projectsRepo.updateProject(projectId, { verificationStatus: null })

    try {
      await this.fixWithClaude(threadId, project.path, errorOutput)

      // Re-install dependencies
      await this.installDependencies(project.path)

      // Run verification
      threadsRepo.updateThreadStatus(threadId, 'verifying')
      this.emit('event', { type: 'verifying', threadId } as GenerationEvent)

      const assignedPort = projectsRepo.getAssignedPort(projectId)
      let passed = false
      for (let attempt = 0; attempt < VERIFY_MAX_ATTEMPTS; attempt++) {
        const currentThread = threadsRepo.getThreadById(threadId)
        if (currentThread?.status === 'cancelled') return

        const result = await this.verifyProject(
          threadId, project.path, projectId, project.runCommand!, assignedPort
        )

        if (result.passed) {
          passed = true
          break
        }

        if (attempt < VERIFY_MAX_ATTEMPTS - 1) {
          await this.fixWithClaude(threadId, project.path, result.errorOutput)
          await this.installDependencies(project.path)
        }
      }

      projectsRepo.updateProject(projectId, {
        verificationStatus: passed ? 'passed' : 'failed'
      })

      threadsRepo.updateThreadStatus(threadId, 'complete')
      this.emit('event', { type: 'complete', threadId } as GenerationEvent)
    } catch (error) {
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        threadsRepo.updateThreadStatus(threadId, 'error')
      }
      throw error
    }
  }
```

**Step 2: Add IPC handler**

In `electron/ipc/generation-handlers.ts`, add after the `generation:cancel` handler:

```typescript
  ipcMain.handle('generation:fixErrors', async (_, projectId: string, errorOutput: string) => {
    try {
      await generationService.fixProjectErrors(projectId, errorOutput)
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  })
```

**Step 3: Add preload bridge**

In `electron/preload.ts`, in the electronAPI object, add:

```typescript
  fixProjectErrors: (projectId: string, errorOutput: string) =>
    ipcRenderer.invoke('generation:fixErrors', projectId, errorOutput),
```

**Step 4: Add type declaration**

In `src/types/electron.d.ts`, in the ElectronAPI interface, after `getActiveGenerations`:

```typescript
      fixProjectErrors: (projectId: string, errorOutput: string) => Promise<{ success: boolean; error?: string }>
```

**Step 5: Commit**

```bash
git add electron/ipc/generation-handlers.ts electron/services/generation-service.ts electron/preload.ts src/types/electron.d.ts
git commit -m "feat: add fixProjectErrors IPC handler"
```

---

### Task 4: Add "Fix this" button to TerminalPanel

**Files:**
- Modify: `src/components/TerminalPanel.tsx` (add Fix this button, fetch last run status)

**Step 1: Update TerminalPanel to track last run status and trigger fix**

In `src/components/TerminalPanel.tsx`:

Add `Wrench` to lucide-react imports. Add `useState` to the react import if not already there.

Add state for fix loading and last run status:
```typescript
  const [fixLoading, setFixLoading] = useState(false)
  const [lastRunStatus, setLastRunStatus] = useState<string | null>(null)
```

In the existing `useEffect` that loads last log (the one with `if (runningProcess) return`), update to also track the status:
```typescript
  useEffect(() => {
    if (runningProcess) {
      setLastRunStatus(null)
      return
    }
    async function loadLastLog() {
      const runs = await window.electronAPI.getAllProcessesByProject(projectId)
      const lastRun = runs.find(r => r.status !== 'running')
      if (lastRun) {
        setLastRunId(lastRun.id)
        setLastRunStatus(lastRun.status)
        const log = await window.electronAPI.getRunLog(lastRun.id)
        setLastLog(log)
      } else {
        setLastRunId(null)
        setLastRunStatus(null)
        setLastLog(null)
      }
    }
    loadLastLog()
  }, [projectId, runningProcess])
```

Add fix handler:
```typescript
  async function handleFix() {
    if (!lastLog) return
    setFixLoading(true)
    try {
      await window.electronAPI.fixProjectErrors(projectId, lastLog)
    } catch (error) {
      console.error('Fix failed:', error)
    } finally {
      setFixLoading(false)
    }
  }
```

In the button bar (the `<button onClick={togglePanel}>` area), add a "Fix this" button when last run crashed:

```typescript
  <div className="flex items-center">
    <button
      onClick={togglePanel}
      className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium border-t border-border hover:bg-muted/50 transition-colors flex-1"
    >
      <Terminal className="size-3" />
      <span>Terminal</span>
      {statusColor && (
        <span className={`size-2 rounded-full ${statusColor}`} />
      )}
    </button>
    {lastRunStatus === 'crashed' && !runningProcess && (
      <button
        onClick={handleFix}
        disabled={fixLoading}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border-t border-l border-border hover:bg-muted/50 transition-colors text-orange-500"
      >
        {fixLoading ? <Loader2 className="size-3 animate-spin" /> : <Wrench className="size-3" />}
        {fixLoading ? 'Fixing...' : 'Fix this'}
      </button>
    )}
  </div>
```

Note: Import `Loader2, Wrench` from lucide-react.

**Step 2: Commit**

```bash
git add src/components/TerminalPanel.tsx
git commit -m "feat: add Fix this button to TerminalPanel"
```

---

### Task 5: Add "Fix this" button to Running page

**Files:**
- Modify: `src/pages/Running.tsx` (add Fix this button in ProjectRunsView header)

**Step 1: Add fix handler and button to ProjectRunsView**

In the `ProjectRunsView` component in `Running.tsx`:

Add state:
```typescript
  const [fixLoading, setFixLoading] = useState(false)
```

Add handler:
```typescript
  async function handleFix() {
    const lastCrashed = runs.find(r => r.status === 'crashed')
    if (!lastCrashed) return
    setFixLoading(true)
    try {
      const log = await window.electronAPI.getRunLog(lastCrashed.id)
      if (log) {
        await window.electronAPI.fixProjectErrors(projectId, log)
      }
    } catch (error) {
      console.error('Fix failed:', error)
    } finally {
      setFixLoading(false)
      await loadData()
    }
  }
```

Add button in the header, between the port info and Run/Stop buttons. Show when no active run and last run was crashed:

```typescript
  {!activeRun && pastRuns[0]?.status === 'crashed' && (
    <Button
      variant="outline"
      size="sm"
      onClick={handleFix}
      disabled={fixLoading}
      className="text-orange-500 border-orange-500/50"
    >
      {fixLoading ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Wrench className="size-4 mr-1" />}
      {fixLoading ? 'Fixing...' : 'Fix this'}
    </Button>
  )}
```

Add `Loader2, Wrench` to the lucide-react import at top of file.

**Step 2: Commit**

```bash
git add src/pages/Running.tsx
git commit -m "feat: add Fix this button to Running page"
```

---

### Task 6: Update InboxDetail to show verifying status

**Files:**
- Modify: `src/pages/InboxDetail.tsx:131-141` (add verifying to badge logic)

**Step 1: Update badge variant logic**

In `src/pages/InboxDetail.tsx`, replace lines 131-141:

```typescript
            <Badge variant={
              thread.status === 'complete' ? 'outline' :
              thread.status === 'error' ? 'destructive' :
              thread.status === 'generating' ? 'default' :
              thread.status === 'verifying' ? 'default' :
              'secondary'
            } className="gap-1">
              {['planning', 'generating', 'verifying'].includes(thread.status) && (
                <Loader2 className="size-3 animate-spin" />
              )}
              {thread.status}
            </Badge>
```

**Step 2: Update cancel button visibility**

On line 150, add 'verifying' to the status check:

```typescript
          {['planning', 'generating', 'reviewing', 'verifying'].includes(thread.status) && tasks.length > 0 && (
```

**Step 3: Commit**

```bash
git add src/pages/InboxDetail.tsx
git commit -m "feat: show verifying status in inbox detail"
```

---

### Task 7: Add verification warning badge to ProjectDetail and ProjectCard

**Files:**
- Modify: `src/pages/ProjectDetail.tsx:267-268` (add warning badge in header)
- Modify: `src/components/ProjectCard.tsx` (add warning indicator)

**Step 1: Add warning badge in ProjectDetail header**

In `src/pages/ProjectDetail.tsx`, after the project name (line 267), add:

```typescript
            <h2 className="text-xl font-bold">{project.name}</h2>
            {project.verificationStatus === 'failed' && (
              <Badge variant="outline" className="text-yellow-500 border-yellow-500/50 gap-1">
                <AlertTriangle className="size-3" />
                May not run
              </Badge>
            )}
```

Add `AlertTriangle` to the lucide-react import.

**Step 2: Add warning in ProjectCard**

In `src/components/ProjectCard.tsx`, find where status badges are rendered and add:

```typescript
  {project.verificationStatus === 'failed' && (
    <Badge variant="outline" className="text-yellow-500 border-yellow-500/50 text-xs">
      ⚠ verify failed
    </Badge>
  )}
```

**Step 3: Commit**

```bash
git add src/pages/ProjectDetail.tsx src/components/ProjectCard.tsx
git commit -m "feat: add verification warning badges"
```

---

### Task 8: Build and fix TypeScript errors

**Files:**
- All modified files from tasks 1-7

**Step 1: Run TypeScript check**

```bash
npx tsc --noEmit
```

Fix any type errors that arise from the changes.

**Step 2: Run Vite build**

```bash
npx vite build
```

Fix any build errors.

**Step 3: Verify processManager.on() return type**

The `verifyProject()` method assumes `processManager.on()` returns a cleanup function. Check `process-manager.ts` to verify this is an EventEmitter. If it uses Node EventEmitter, change to:

```typescript
const onOutput = (data: any) => { /* ... */ }
const onExit = (data: any) => { /* ... */ }
processManager.on('output', onOutput)
processManager.on('exit', onExit)

// In finish():
processManager.removeListener('output', onOutput)
processManager.removeListener('exit', onExit)
```

**Step 4: Commit any fixes**

```bash
git add -A
git commit -m "fix: resolve TypeScript errors from verification feature"
```

---

### Task 9: Import messagesRepo in generation service

**Files:**
- Modify: `electron/services/generation-service.ts` (verify messagesRepo is imported)

The `fixProjectErrors()` method uses `messagesRepo.createMessage()`. Verify that `generation-messages` repo is imported at the top of `generation-service.ts`. If not, add:

```typescript
import * as messagesRepo from '../database/repositories/generation-messages'
```

Also verify `threadsRepo.createThread()` exists and accepts `{ userPrompt, projectId }`. Check `generation-threads.ts` for the exact signature.

**Step 1: Verify imports and method signatures**

Read the top of `generation-service.ts` and `generation-threads.ts` to check.

**Step 2: Fix any missing imports or signature mismatches**

**Step 3: Commit if changes needed**

```bash
git add electron/services/generation-service.ts
git commit -m "fix: add missing imports for fix-this feature"
```
