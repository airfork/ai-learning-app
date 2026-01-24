# Review Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix all critical, high-severity, and medium-severity issues identified in the 2026-01-24 code review.

**Architecture:** Address issues in priority order: critical security fixes first, then high-severity functional bugs, then medium-severity issues. Each fix should be isolated and testable. Where possible, add regression tests.

**Tech Stack:** TypeScript, Electron, React, SQLite (better-sqlite3), Node child_process

---

## Priority 1: Critical Security Fixes

### Task 1: Fix XSS Vulnerability in LessonViewer

The `LessonViewer` component uses `dangerouslySetInnerHTML` with unsanitized markdown content from project files. In Electron, this allows arbitrary script execution with access to `window.electronAPI`, leading to RCE.

**Files:**
- Modify: `src/components/LessonViewer.tsx:9-43`
- Install: `dompurify` and `@types/dompurify`

**Step 1: Install DOMPurify**

Run: `npm install dompurify && npm install -D @types/dompurify`
Expected: Package added to package.json

**Step 2: Add sanitization to renderMarkdown**

```typescript
import DOMPurify from 'dompurify'

function renderMarkdown(content: string): string {
  let html = content
    .split('\n')
    .map((line) => {
      if (line.startsWith('# ')) {
        return `<h1 class="text-2xl font-bold mb-4 text-foreground">${escapeHtml(line.slice(2))}</h1>`
      } else if (line.startsWith('## ')) {
        return `<h2 class="text-xl font-semibold mb-3 text-foreground mt-6">${escapeHtml(line.slice(3))}</h2>`
      } else if (line.startsWith('### ')) {
        return `<h3 class="text-lg font-semibold mb-2 text-foreground mt-4">${escapeHtml(line.slice(4))}</h3>`
      } else if (line.startsWith('- ')) {
        return `<li class="ml-4 text-muted-foreground">${escapeHtml(line.slice(2))}</li>`
      } else if (line.startsWith('```')) {
        return line === '```' ? '</code></pre>' : '<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto"><code class="text-sm text-muted-foreground">'
      } else if (line.trim() === '') {
        return '<br/>'
      } else {
        return `<p class="mb-2 text-muted-foreground leading-relaxed">${escapeHtml(line)}</p>`
      }
    })
    .join('\n')

  html = html.replace(/(<li.*<\/li>\n)+/g, (match) => `<ul class="mb-4 list-disc list-inside space-y-1">${match}</ul>`)

  // Handle inline code - escape first, then wrap
  html = html.replace(/`([^`]+)`/g, '<code class="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">$1</code>')

  // Handle bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-foreground">$1</strong>')

  // Handle italic
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>')

  // Sanitize the final HTML - allow only safe tags and attributes
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em'],
    ALLOWED_ATTR: ['class']
  })
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
```

**Step 3: Verify fix**

Test by creating a malicious markdown file and confirming scripts don't execute.

**Step 4: Commit**

```bash
git add src/components/LessonViewer.tsx package.json package-lock.json
git commit -m "$(cat <<'EOF'
fix(security): sanitize markdown HTML to prevent XSS/RCE

- Add DOMPurify to sanitize rendered HTML
- Escape raw text before inserting into HTML
- Whitelist only safe tags and class attribute
- Prevents arbitrary script execution from malicious markdown

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Fix Command Injection in Claude CLI Spawning

Both `generation-service.ts` and `chat-service.ts` use `shell: true` with user-supplied prompts passed as arguments. Shell metacharacters in prompts can break execution or allow injection.

**Files:**
- Modify: `electron/services/generation-service.ts:300-336`
- Modify: `electron/services/chat-service.ts:131-162`

**Step 1: Create safe spawn helper**

Create a helper that avoids shell execution and escapes arguments properly.

In `electron/services/generation-service.ts`, replace the `spawnClaude` method:

```typescript
private spawnClaude(threadId: string, prompt: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = ''
    let errorOutput = ''

    // SECURITY: Avoid shell: true to prevent command injection
    // Pass prompt as a separate argument - child_process handles escaping
    const proc = spawn('claude', ['-p', prompt, '--output-format', 'text'], {
      cwd,
      shell: false,  // CRITICAL: no shell interpolation
      env: { ...process.env }
    })

    this.activeProcesses.set(threadId, proc)

    proc.stdout?.on('data', (data: Buffer) => {
      output += data.toString()
    })

    proc.stderr?.on('data', (data: Buffer) => {
      errorOutput += data.toString()
    })

    proc.on('close', (code) => {
      this.activeProcesses.delete(threadId)

      if (code === 0) {
        resolve(output)
      } else {
        reject(new Error(errorOutput || `Claude exited with code ${code}`))
      }
    })

    proc.on('error', (err) => {
      this.activeProcesses.delete(threadId)
      reject(err)
    })
  })
}
```

**Step 2: Apply same fix to chat-service.ts**

```typescript
private spawnClaude(prompt: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = ''
    let errorOutput = ''

    // SECURITY: shell: false prevents command injection from user messages
    const proc = spawn('claude', ['-p', prompt, '--output-format', 'text'], {
      cwd,
      shell: false,
      env: { ...process.env }
    })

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

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts electron/services/chat-service.ts
git commit -m "$(cat <<'EOF'
fix(security): prevent command injection in Claude CLI spawning

- Set shell: false in spawn() calls
- Pass prompt as separate argument, not interpolated
- Node handles argument escaping when shell is disabled

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Fix Generation Pipeline Not Writing Files

The generation service spawns Claude but only captures stdout - it never writes the generated content to files. This means "successful" generations produce empty projects.

**Files:**
- Modify: `electron/services/generation-service.ts:221-228` (executeTask method)
- Modify: `electron/services/generation-service.ts:230-261` (buildTaskPrompt method)

**Step 1: Update executeTask to write output to files**

The Claude CLI with `-p` flag outputs to stdout. We need to capture that output and write it to the appropriate file based on the task.

```typescript
private async executeTask(
  threadId: string,
  task: tasksRepo.GenerationTask,
  projectPath: string
) {
  const taskPrompt = this.buildTaskPrompt(task)
  const output = await this.spawnClaude(threadId, taskPrompt, projectPath)

  // Write output to file based on task type
  if (task.taskType === 'create_file' && task.taskData.path) {
    const filePath = path.join(projectPath, task.taskData.path as string)
    const fileDir = path.dirname(filePath)

    // Ensure directory exists
    if (!fs.existsSync(fileDir)) {
      fs.mkdirSync(fileDir, { recursive: true })
    }

    // Extract code from output (may be wrapped in markdown code blocks)
    const content = this.extractCodeFromOutput(output, filePath)
    fs.writeFileSync(filePath, content, 'utf-8')
  } else if (task.taskType === 'create_readme') {
    const readmePath = path.join(projectPath, 'README.md')
    fs.writeFileSync(readmePath, output.trim(), 'utf-8')
  } else if (task.taskType === 'create_lesson') {
    const lessonPath = path.join(projectPath, 'LESSON.md')
    fs.writeFileSync(lessonPath, output.trim(), 'utf-8')
  }
}

private extractCodeFromOutput(output: string, filePath: string): string {
  // Try to extract code from markdown code blocks
  const ext = path.extname(filePath).slice(1)
  const codeBlockRegex = new RegExp(`\`\`\`(?:${ext})?\\n([\\s\\S]*?)\`\`\``, 'i')
  const match = output.match(codeBlockRegex)

  if (match) {
    return match[1].trim()
  }

  // Fallback: try generic code block
  const genericMatch = output.match(/```\w*\n([\s\S]*?)```/)
  if (genericMatch) {
    return genericMatch[1].trim()
  }

  // No code block found, return trimmed output
  return output.trim()
}
```

**Step 2: Update buildTaskPrompt to ask for clean code output**

```typescript
private buildTaskPrompt(task: tasksRepo.GenerationTask): string {
  switch (task.taskType) {
    case 'create_file':
      return `Create the file "${task.taskData.path}" with the following purpose: ${task.taskData.description}

Write production-quality code with:
- Clear comments explaining key concepts
- Proper error handling
- Good coding practices

This is for a learning project, so include educational comments.

IMPORTANT: Output ONLY the file content wrapped in a markdown code block. Do not include any other text before or after the code block.`

    case 'create_readme':
      return `Create a comprehensive README.md that includes:
- Project title and description
- Setup instructions
- How to run the project
- Key concepts covered
- Learning objectives

Output ONLY the README content in markdown format.`

    case 'create_lesson':
      return `Create a LESSON.md file that teaches the concepts in this project:
- Start with an introduction to what will be learned
- Explain each key concept with examples from the code
- Include exercises for the learner
- End with a summary and next steps

Output ONLY the lesson content in markdown format.`

    default:
      return `Execute this task: ${task.taskType}
Data: ${JSON.stringify(task.taskData, null, 2)}

Output the result directly without any wrapper text.`
  }
}
```

**Step 3: Update finalizeProject to write lesson file**

```typescript
private async finalizeProject(threadId: string, projectPath: string) {
  const thread = threadsRepo.getThreadById(threadId)
  if (!thread || !thread.projectId) return

  const lessonPrompt = `Based on this project, create a LESSON.md file that teaches the key concepts.
The lesson should:
1. Introduce what the student will learn
2. Walk through the code file by file
3. Explain the key patterns and concepts
4. Include exercises and challenges
5. Provide a summary

Make it engaging and educational.

Output ONLY the lesson content in markdown format.`

  try {
    const output = await this.spawnClaude(threadId, lessonPrompt, projectPath)

    // Write lesson file
    const lessonPath = path.join(projectPath, 'LESSON.md')
    fs.writeFileSync(lessonPath, output.trim(), 'utf-8')

    // Update project with lesson file path
    projectsRepo.updateProject(thread.projectId, {
      lessonFile: lessonPath,
      status: 'complete'
    })

    threadsRepo.updateThreadStatus(threadId, 'complete')
    this.emit('event', { type: 'complete', threadId } as GenerationEvent)

  } catch (error) {
    threadsRepo.updateThreadStatus(threadId, 'error')
  }
}
```

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "$(cat <<'EOF'
fix: generation pipeline now writes files to disk

- Extract code from Claude output and write to filesystem
- Handle markdown code block wrapping in output
- Create directories as needed for nested files
- Write README.md and LESSON.md files

Fixes critical issue where generations produced empty projects.

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

## Priority 2: High-Severity Fixes

### Task 4: Fix Event Listener Cleanup in Preload

The `removeAllListeners` call removes ALL listeners for an event globally, so unmounting one component breaks other views using the same event.

**Files:**
- Modify: `electron/preload.ts:35-47` (onProcessOutput, onProcessExit, onProcessError)
- Modify: `electron/preload.ts:82-98` (onGenerationEvent)

**Step 1: Fix process event listeners**

Replace `removeAllListeners` with `removeListener` using the specific callback:

```typescript
// Process event listeners
onProcessOutput: (callback: (output: { id: string; type: string; data: string }) => void) => {
  const handler = (_event: unknown, output: { id: string; type: string; data: string }) => callback(output)
  ipcRenderer.on('process:output', handler)
  return () => ipcRenderer.removeListener('process:output', handler)
},
onProcessExit: (callback: (data: { id: string; code: number | null; signal: string | null }) => void) => {
  const handler = (_event: unknown, data: { id: string; code: number | null; signal: string | null }) => callback(data)
  ipcRenderer.on('process:exit', handler)
  return () => ipcRenderer.removeListener('process:exit', handler)
},
onProcessError: (callback: (data: { id: string; error: string }) => void) => {
  const handler = (_event: unknown, data: { id: string; error: string }) => callback(data)
  ipcRenderer.on('process:error', handler)
  return () => ipcRenderer.removeListener('process:error', handler)
},
```

**Step 2: Fix generation event listener**

```typescript
onGenerationEvent: (callback: (event: {
  type: string
  threadId: string
  taskId?: string
  message?: string
  data?: Record<string, unknown>
}) => void) => {
  const handler = (_e: unknown, event: {
    type: string
    threadId: string
    taskId?: string
    message?: string
    data?: Record<string, unknown>
  }) => callback(event)
  ipcRenderer.on('generation:event', handler)
  return () => ipcRenderer.removeListener('generation:event', handler)
},
```

**Step 3: Commit**

```bash
git add electron/preload.ts
git commit -m "$(cat <<'EOF'
fix: event listener cleanup uses removeListener instead of removeAllListeners

- Store handler reference to enable targeted removal
- Prevents one component from breaking other views on unmount

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Fix Process Command Parsing

The process handler splits commands on spaces, which breaks quoted arguments and paths with spaces.

**Files:**
- Modify: `electron/ipc/process-handlers.ts:10-15`
- Modify: `electron/services/process-manager.ts:26-34`

**Step 1: Update process handler to preserve the full command**

```typescript
ipcMain.handle('process:start', async (_event, projectId: string, command: string, cwd: string) => {
  // Don't split the command - pass it whole and let the shell handle parsing
  // This preserves quoted arguments and complex commands like "npm run dev -- --port 3000"
  const info = processManager.spawn(projectId, command, cwd)

  // Persist to database
  const record = processRepo.createProcess({
    projectId,
    pid: info.pid,
    command,
    cwd
  })

  managerToDbIdMap.set(info.id, record.id)

  return {
    id: record.id,
    managerId: info.id,
    pid: info.pid,
    status: info.status
  }
})
```

**Step 2: Update ProcessManager.spawn signature and implementation**

```typescript
spawn(projectId: string, command: string, cwd: string): ProcessInfo {
  const id = uuid()
  const startedAt = new Date().toISOString()

  // Use shell: true with the full command string
  // This properly handles quoted args, pipes, and complex commands
  const proc = spawn(command, [], {
    cwd,
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1' }
  })

  const info: ProcessInfo = {
    id,
    projectId,
    pid: proc.pid!,
    command,
    args: [], // Deprecated, command contains full string
    cwd,
    startedAt,
    status: 'running'
  }

  // ... rest unchanged
}
```

**Step 3: Commit**

```bash
git add electron/ipc/process-handlers.ts electron/services/process-manager.ts
git commit -m "$(cat <<'EOF'
fix: preserve full command string for proper shell parsing

- Don't split command on spaces
- Pass full command to shell for proper handling of quotes and pipes
- Fixes commands like 'npm run dev -- --port 3000'

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Fix Duplicate Project Creation on Generation Restart

`startGeneration` always creates a new project even if `thread.projectId` exists, causing duplicates.

**Files:**
- Modify: `electron/services/generation-service.ts:29-58`

**Step 1: Check for existing project before creating**

```typescript
async startGeneration(threadId: string) {
  const thread = threadsRepo.getThreadById(threadId)
  if (!thread) {
    throw new Error(`Thread ${threadId} not found`)
  }

  // Update status to planning
  threadsRepo.updateThreadStatus(threadId, 'planning')
  this.emit('event', { type: 'planning', threadId } as GenerationEvent)

  let projectPath: string
  let projectId: string

  // Check if thread already has a project
  if (thread.projectId) {
    const existingProject = projectsRepo.getProjectById(thread.projectId)
    if (existingProject) {
      projectPath = existingProject.path
      projectId = existingProject.id

      // Reset project status for regeneration
      projectsRepo.updateProject(projectId, { status: 'generating' })

      // Clear existing tasks for this thread (they'll be regenerated)
      tasksRepo.deleteTasksByThreadId(threadId)
    } else {
      // Project was deleted, create new one
      const result = this.createNewProject(thread.userPrompt)
      projectPath = result.path
      projectId = result.id
      threadsRepo.updateThreadProjectId(threadId, projectId)
    }
  } else {
    // No existing project, create new one
    const result = this.createNewProject(thread.userPrompt)
    projectPath = result.path
    projectId = result.id
    threadsRepo.updateThreadProjectId(threadId, projectId)
  }

  // Start the planning phase
  await this.runPlanner(threadId, thread.userPrompt, projectPath)
}

private createNewProject(userPrompt: string): { id: string; path: string } {
  const settings = settingsRepo.getAllSettings()
  const projectsDir = settings.projectsDirectory || path.join(os.homedir(), 'AILearningProjects')
  const projectName = this.generateProjectName(userPrompt)
  const projectPath = path.join(projectsDir, projectName)

  if (!fs.existsSync(projectPath)) {
    fs.mkdirSync(projectPath, { recursive: true })
  }

  const project = projectsRepo.createProject({
    path: projectPath,
    name: projectName
  })

  return { id: project.id, path: projectPath }
}
```

**Step 2: Add deleteTasksByThreadId to tasks repository**

In `electron/database/repositories/generation-tasks.ts`:

```typescript
export function deleteTasksByThreadId(threadId: string): number {
  const stmt = db.prepare('DELETE FROM generation_tasks WHERE thread_id = ?')
  const result = stmt.run(threadId)
  return result.changes
}
```

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts electron/database/repositories/generation-tasks.ts
git commit -m "$(cat <<'EOF'
fix: reuse existing project when restarting generation

- Check thread.projectId before creating new project
- Clear old tasks and regenerate on restart
- Handle case where project was deleted

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Fix Dependency Mapping for Later Tasks

Dependencies on later tasks (higher indices) are silently dropped because the task ID doesn't exist yet when mapping.

**Files:**
- Modify: `electron/services/generation-service.ts:128-144`

**Step 1: Two-pass approach - create tasks first, then set dependencies**

```typescript
// In runPlanner method, replace the task creation loop:

// Create tasks in database - first pass: create all tasks
const taskIdMap = new Map<number, string>()

for (let i = 0; i < plan.tasks.length; i++) {
  const taskDef = plan.tasks[i]

  // Create task without dependencies first
  const task = tasksRepo.createTask({
    threadId,
    taskType: taskDef.type,
    taskData: taskDef.data || {},
    dependencies: [] // Set empty, will update in second pass
  })

  taskIdMap.set(i, task.id)
}

// Second pass: update dependencies now that all task IDs exist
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
```

**Step 2: Add updateTaskDependencies to tasks repository**

In `electron/database/repositories/generation-tasks.ts`:

```typescript
export function updateTaskDependencies(taskId: string, dependencies: string[]): void {
  const stmt = db.prepare('UPDATE generation_tasks SET dependencies = ? WHERE id = ?')
  stmt.run(JSON.stringify(dependencies), taskId)
}
```

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts electron/database/repositories/generation-tasks.ts
git commit -m "$(cat <<'EOF'
fix: support dependencies on later tasks in generation plan

- Two-pass task creation: create all tasks, then set dependencies
- All task IDs exist before dependency resolution
- Add updateTaskDependencies repository method

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Fix Generation Cancellation

Cancellation only kills the process and marks thread as error, leaving tasks in mixed states with no cancellation event.

**Files:**
- Modify: `electron/services/generation-service.ts:351-359`

**Step 1: Improve cancelGeneration**

```typescript
cancelGeneration(threadId: string) {
  const proc = this.activeProcesses.get(threadId)
  if (proc) {
    proc.kill('SIGTERM')
    this.activeProcesses.delete(threadId)
  }

  // Mark all running/pending tasks as cancelled
  const tasks = tasksRepo.getTasksByThreadId(threadId)
  for (const task of tasks) {
    if (task.status === 'running' || task.status === 'pending') {
      tasksRepo.updateTaskStatus(task.id, 'cancelled')
    }
  }

  // Mark thread as cancelled (not error)
  threadsRepo.updateThreadStatus(threadId, 'cancelled')

  // Emit cancellation event for UI
  this.emit('event', {
    type: 'cancelled',
    threadId,
    message: 'Generation was cancelled by user'
  } as GenerationEvent)
}
```

**Step 2: Add 'cancelled' to GenerationEvent type**

```typescript
export interface GenerationEvent {
  type: 'planning' | 'task_start' | 'task_complete' | 'task_failed' | 'complete' | 'error' | 'cancelled'
  threadId: string
  taskId?: string
  message?: string
  data?: Record<string, unknown>
}
```

**Step 3: Add 'cancelled' status to task repository**

Verify the database schema supports 'cancelled' status, or add migration if needed.

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "$(cat <<'EOF'
fix: proper cancellation of generation with cleanup

- Mark all pending/running tasks as cancelled
- Mark thread as 'cancelled' not 'error'
- Emit cancellation event for UI state update

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

## Priority 3: Medium-Severity Fixes

### Task 9: Fix Settings Quality Threshold Scale

Settings UI uses 0-1 scale but DB expects 1-5. Owner requirement: use 1-5 scale.

**Files:**
- Modify: `src/pages/Settings.tsx:23-31` (initial state)
- Modify: `src/pages/Settings.tsx:127-138` (input field)

**Step 1: Update Settings component**

```typescript
const [formData, setFormData] = useState({
  projectsDirectory: '',
  maxParallelGenerators: 3,
  maxIterationsPerTask: 5,
  qualityThreshold: 3.5,  // Changed from 0.8 to 3.5 (1-5 scale)
  maxTasksPerProject: 50,
  embeddingStrategy: 'local' as 'local' | 'codex' | 'hybrid',
  refreshIntervalMinutes: 60
})

// In the form, update the input:
<div className="space-y-2">
  <Label htmlFor="qualityThreshold">Quality Threshold (1-5)</Label>
  <Input
    id="qualityThreshold"
    type="number"
    step={0.5}
    value={formData.qualityThreshold}
    onChange={(e) => {
      const val = parseFloat(e.target.value)
      if (!isNaN(val)) {
        handleChange('qualityThreshold', Math.min(5, Math.max(1, val)))
      }
    }}
    min={1}
    max={5}
  />
  <p className="text-xs text-muted-foreground">Minimum quality score (1=lowest, 5=highest)</p>
</div>
```

**Step 2: Commit**

```bash
git add src/pages/Settings.tsx
git commit -m "$(cat <<'EOF'
fix: use 1-5 scale for quality threshold setting

- Change default from 0.8 to 3.5
- Update input min/max from 0-1 to 1-5
- Add helper text explaining the scale

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Fix NaN Storage from Empty Numeric Inputs

Empty numeric inputs can store NaN in SQLite, breaking subsequent logic.

**Files:**
- Modify: `src/pages/Settings.tsx:104-150` (numeric inputs)

**Step 1: Add validation to prevent NaN**

```typescript
const handleNumericChange = (field: string, value: string, defaultValue: number) => {
  const parsed = parseInt(value, 10)
  // Use default if empty or NaN
  const finalValue = isNaN(parsed) ? defaultValue : parsed
  setFormData(prev => ({ ...prev, [field]: finalValue }))
}

const handleFloatChange = (field: string, value: string, defaultValue: number, min: number, max: number) => {
  const parsed = parseFloat(value)
  if (isNaN(parsed)) {
    setFormData(prev => ({ ...prev, [field]: defaultValue }))
  } else {
    setFormData(prev => ({ ...prev, [field]: Math.min(max, Math.max(min, parsed)) }))
  }
}

// Update inputs:
<Input
  id="maxParallelGenerators"
  type="number"
  value={formData.maxParallelGenerators}
  onChange={(e) => handleNumericChange('maxParallelGenerators', e.target.value, 3)}
  min={1}
  max={10}
/>

<Input
  id="maxIterationsPerTask"
  type="number"
  value={formData.maxIterationsPerTask}
  onChange={(e) => handleNumericChange('maxIterationsPerTask', e.target.value, 5)}
  min={1}
  max={20}
/>

<Input
  id="qualityThreshold"
  type="number"
  step={0.5}
  value={formData.qualityThreshold}
  onChange={(e) => handleFloatChange('qualityThreshold', e.target.value, 3.5, 1, 5)}
  min={1}
  max={5}
/>

<Input
  id="maxTasksPerProject"
  type="number"
  value={formData.maxTasksPerProject}
  onChange={(e) => handleNumericChange('maxTasksPerProject', e.target.value, 50)}
  min={1}
  max={100}
/>

<Input
  id="refreshIntervalMinutes"
  type="number"
  value={formData.refreshIntervalMinutes}
  onChange={(e) => handleNumericChange('refreshIntervalMinutes', e.target.value, 60)}
  min={1}
  max={1440}
/>
```

**Step 2: Commit**

```bash
git add src/pages/Settings.tsx
git commit -m "$(cat <<'EOF'
fix: prevent NaN storage from empty numeric inputs

- Add validation handlers that use defaults for empty/NaN values
- Clamp values to min/max bounds

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 11: Fix Chat Auto-Scroll Ref

ScrollArea doesn't forward refs, so auto-scroll doesn't work.

**Files:**
- Modify: `src/components/ui/scroll-area.tsx:8-29`
- Modify: `src/components/ChatInterface.tsx:29-37, 101`

**Step 1: Add ref forwarding to ScrollArea**

```typescript
import * as React from "react"
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area"

import { cn } from "@/lib/utils"

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Viewport>,
  React.ComponentProps<typeof ScrollAreaPrimitive.Root>
>(({ className, children, ...props }, ref) => (
  <ScrollAreaPrimitive.Root
    data-slot="scroll-area"
    className={cn("relative", className)}
    {...props}
  >
    <ScrollAreaPrimitive.Viewport
      ref={ref}
      data-slot="scroll-area-viewport"
      className="focus-visible:ring-ring/50 size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:outline-1"
    >
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollBar />
    <ScrollAreaPrimitive.Corner />
  </ScrollAreaPrimitive.Root>
))
ScrollArea.displayName = "ScrollArea"
```

**Step 2: Commit**

```bash
git add src/components/ui/scroll-area.tsx
git commit -m "$(cat <<'EOF'
fix: forward ref in ScrollArea for auto-scroll support

- Use React.forwardRef to pass ref to Viewport element
- Enables scrollTop manipulation in ChatInterface

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 12: Implement Process Reattachment on App Restart (Owner Requirement)

Currently, running processes are marked as crashed on restart. Owner requires reattachment.

**Files:**
- Modify: `electron/ipc/process-handlers.ts:120-161`
- Modify: `electron/services/process-manager.ts` (add reattach method)

**Step 1: Add reattach capability to ProcessManager**

Note: Node.js cannot fully reattach to an existing process's stdout/stderr. However, we can:
1. Track that the process is still alive
2. Store the PID and allow killing it
3. Show "reattached" status in UI (output unavailable)

```typescript
// In process-manager.ts, add:
reattach(id: string, projectId: string, pid: number, command: string, cwd: string): ProcessInfo | null {
  // Verify PID is alive
  if (!this.checkPidAlive(pid)) {
    return null
  }

  const info: ProcessInfo = {
    id,
    projectId,
    pid,
    command,
    args: [],
    cwd,
    startedAt: new Date().toISOString(),
    status: 'running'
  }

  // We can't capture stdout/stderr from an existing process,
  // but we can track it and allow killing
  this.processInfo.set(id, info)

  return info
}

killByPid(pid: number): boolean {
  try {
    process.kill(pid, 'SIGTERM')
    return true
  } catch {
    return false
  }
}
```

**Step 2: Update cleanupStaleProcesses to reattach**

```typescript
export function cleanupStaleProcesses() {
  const runningRecords = processRepo.getRunningProcesses()

  let reattached = 0
  let markedCrashed = 0

  for (const record of runningRecords) {
    if (record.pid) {
      const isAlive = processManager.checkPidAlive(record.pid)

      if (isAlive) {
        // Process is still running - reattach (for kill capability)
        const info = processManager.reattach(
          record.id,
          record.projectId,
          record.pid,
          record.command,
          record.cwd
        )

        if (info) {
          managerToDbIdMap.set(record.id, record.id)
          // Update status to indicate reattachment (output unavailable)
          processRepo.updateProcessStatus(record.id, 'reattached')
          reattached++
          console.log(`Reattached to process ${record.pid} (${record.command})`)
        } else {
          processRepo.updateProcessStatus(record.id, 'crashed')
          markedCrashed++
        }
      } else {
        processRepo.updateProcessStatus(record.id, 'crashed')
        markedCrashed++
      }
    } else {
      processRepo.updateProcessStatus(record.id, 'crashed')
      markedCrashed++
    }
  }

  if (reattached > 0 || markedCrashed > 0) {
    console.log(`Startup: ${reattached} processes reattached, ${markedCrashed} marked crashed`)
  }

  const cleanedCount = processRepo.cleanupOldProcesses(7)
  if (cleanedCount > 0) {
    console.log(`Cleaned up ${cleanedCount} old process records`)
  }
}
```

**Step 3: Update ProcessInfo type and DB schema**

Add 'reattached' as a valid status.

**Step 4: Commit**

```bash
git add electron/ipc/process-handlers.ts electron/services/process-manager.ts electron/database/repositories/processes.ts
git commit -m "$(cat <<'EOF'
feat: reattach to running processes on app restart

- Add reattach method to ProcessManager
- Track PIDs and allow killing reattached processes
- 'reattached' status indicates output unavailable but process tracked
- Satisfies owner requirement for process persistence

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>
EOF
)"
```

---

## Summary

This plan addresses all issues from the review in priority order:

**Critical (3 tasks):**
1. XSS/RCE in LessonViewer - sanitize HTML with DOMPurify
2. Command injection in CLI spawning - use shell: false
3. Generation not writing files - write output to filesystem

**High (5 tasks):**
4. Event listener cleanup - use removeListener with specific callback
5. Process command parsing - preserve full command string
6. Duplicate project creation - reuse existing project
7. Dependency mapping - two-pass task creation
8. Cancellation cleanup - mark tasks cancelled, emit event

**Medium (4 tasks):**
9. Quality threshold scale - change to 1-5 scale
10. NaN in numeric inputs - validate with defaults
11. Chat auto-scroll - forward ref in ScrollArea
12. Process reattachment - track and allow killing reattached processes

Total: 12 tasks to implement.
