import { spawn, ChildProcess, execSync } from 'child_process'
import { EventEmitter } from 'events'
import * as threadsRepo from '../database/repositories/generation-threads'
import * as tasksRepo from '../database/repositories/generation-tasks'
import * as settingsRepo from '../database/repositories/settings'
import * as projectsRepo from '../database/repositories/projects'
import * as messagesRepo from '../database/repositories/generation-messages'
import { detectLanguages, detectFrameworksAndPackageManager } from './project-scanner'
import { processManager, ProcessOutput } from './process-manager'
import path from 'path'
import fs from 'fs'
import os from 'os'

const VERIFY_SUCCESS_PATTERNS = /ready|listening|compiled successfully|started|running at|available at|server running/i
const VERIFY_FAILURE_PATTERNS = /Error:|failed to compile|EADDRINUSE|Cannot find module|ENOENT|SyntaxError|TypeError|ReferenceError|MODULE_NOT_FOUND/i
const VERIFY_TIMEOUT_MS = 15_000
const VERIFY_MAX_ATTEMPTS = 3

// Log file setup - overwrites on each start
const LOG_FILE = path.join(os.tmpdir(), 'ai-learning-platform-generation.log')
let logStream: fs.WriteStream | null = null

function initLogFile() {
  try {
    // Close existing stream if any
    if (logStream) {
      logStream.end()
    }
    // Create/overwrite log file
    logStream = fs.createWriteStream(LOG_FILE, { flags: 'w' })
    const startMsg = `=== Generation Service Log Started: ${new Date().toISOString()} ===\n`
    logStream.write(startMsg)
    console.log(`[generation-service] Log file: ${LOG_FILE}`)
  } catch (err) {
    console.error('[generation-service] Failed to create log file:', err)
  }
}

function writeLog(level: string, context: string, message: string, data?: Record<string, unknown>) {
  const timestamp = new Date().toISOString()
  const dataStr = data ? ` ${JSON.stringify(data)}` : ''
  const logLine = `[${timestamp}] [${level}] [${context}] ${message}${dataStr}\n`

  // Write to file
  if (logStream) {
    logStream.write(logLine)
  }

  // Also write to console
  const consoleTimestamp = timestamp.split('T')[1].slice(0, 12)
  console.log(`[${consoleTimestamp}] [generation-service] [${context}] ${message}${dataStr}`)
}

// Debug logging - enabled in development
const DEBUG = process.env.NODE_ENV !== 'production'
function debug(context: string, message: string, data?: Record<string, unknown>) {
  if (DEBUG) {
    writeLog('DEBUG', context, message, data)
  }
}

function log(context: string, message: string, data?: Record<string, unknown>) {
  writeLog('INFO', context, message, data)
}

function logError(context: string, message: string, data?: Record<string, unknown>) {
  writeLog('ERROR', context, message, data)
}

// Initialize log file on module load
initLogFile()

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

export interface GenerationEvent {
  type: 'planning' | 'task_start' | 'task_complete' | 'task_failed' | 'complete' | 'error' | 'cancelled' | 'replanning' | 'plan_updated' | 'verifying' | 'verification_fix' | 'fix_started'
  threadId: string
  taskId?: string
  message?: string
  data?: Record<string, unknown>
}

class GenerationService extends EventEmitter {
  private activeProcesses: Map<string, Set<ChildProcess>> = new Map()

  async initialize() {
    // Service initialization - currently no-op but kept for future use
    settingsRepo.getAllSettings() // Ensure settings are loaded
  }

  async startGeneration(threadId: string) {
    log('startGeneration', 'Starting generation', { threadId })
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) {
      debug('startGeneration', 'Thread not found', { threadId })
      throw new Error(`Thread ${threadId} not found`)
    }

    // Update status to planning
    threadsRepo.updateThreadStatus(threadId, 'planning')
    this.emit('event', { type: 'planning', threadId } as GenerationEvent)

    let projectPath: string

    // Check if thread already has a project
    if (thread.projectId) {
      debug('startGeneration', 'Thread has existing projectId', { projectId: thread.projectId })
      const existingProject = projectsRepo.getProjectById(thread.projectId)
      if (existingProject) {
        projectPath = existingProject.path
        debug('startGeneration', 'Using existing project', { projectPath })

        // Reset project status for regeneration
        projectsRepo.updateProject(existingProject.id, { status: 'generating' })

        // Clear existing tasks for this thread (they'll be regenerated)
        tasksRepo.deleteTasksByThreadId(threadId)
      } else {
        // Project was deleted, create new one
        debug('startGeneration', 'Project was deleted, creating new one')
        projectPath = this.createNewProject(threadId, thread.userPrompt)
      }
    } else {
      // No existing project, create new one
      debug('startGeneration', 'No existing project, creating new one')
      projectPath = this.createNewProject(threadId, thread.userPrompt)
    }

    // Start the planning phase
    debug('startGeneration', 'Starting planner', { projectPath })
    await this.runPlanner(threadId, thread.userPrompt, projectPath)
  }

  private createNewProject(threadId: string, userPrompt: string): string {
    debug('createNewProject', 'Creating new project', { threadId })
    const settings = settingsRepo.getAllSettings()
    const projectsDir = settings.projectsDirectory || path.join(os.homedir(), 'AILearningProjects')
    const projectName = this.generateProjectName(userPrompt)
    const projectPath = path.join(projectsDir, projectName)
    debug('createNewProject', 'Project path determined', { projectsDir, projectName, projectPath })

    try {
      if (!fs.existsSync(projectPath)) {
        fs.mkdirSync(projectPath, { recursive: true })
        debug('createNewProject', 'Created directory')
      } else {
        debug('createNewProject', 'Directory already exists')
      }
    } catch (error) {
      debug('createNewProject', 'Failed to create directory', { error: error instanceof Error ? error.message : 'Unknown' })
      throw new Error(`Failed to create directory ${projectPath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    const project = projectsRepo.createProject({
      path: projectPath,
      name: projectName
    })
    debug('createNewProject', 'Project created in database', { projectId: project.id })

    // Link thread to project
    threadsRepo.updateThreadProjectId(threadId, project.id)
    debug('createNewProject', 'Thread linked to project')

    // Assign a port for this project
    const port = projectsRepo.assignPort(project.id)
    debug('createNewProject', 'Assigned port', { port })

    return projectPath
  }

  private generateProjectName(prompt: string): string {
    // Extract key words from prompt to create a project name
    const words = prompt
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(w => w.length > 3)
      .slice(0, 3)

    const timestamp = Date.now().toString(36)
    return `${words.join('-')}-${timestamp}`
  }

  private async runPlanner(threadId: string, userPrompt: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    const assignedPort = thread?.projectId
      ? projectsRepo.getAssignedPort(thread.projectId)
      : null
    const portInstruction = assignedPort
      ? `\nThis project has been assigned port ${assignedPort} for running dev servers. If the project includes a dev server, ensure the run command uses this port (e.g., "npm run dev -- --port ${assignedPort}" for Vite projects).\n`
      : ''

    const plannerPrompt = `You are creating a learning project for a student.
The student wants to learn from: "${userPrompt}"
${portInstruction}
Create a detailed project plan that includes:
1. Project structure and files to create
2. Key concepts that will be taught
3. Step-by-step implementation tasks

Output your plan as a JSON object with this structure:
{
  "name": "A descriptive, human-readable project title (e.g., 'React Counter with State Management')",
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
Keep it simple but educational. Include a README.md and any necessary configuration files.

CRITICAL: Output ONLY a valid JSON object with no additional text before or after. Do not include explanations, markdown formatting, or code blocks. Just the raw JSON object.`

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
        logError('runPlanner', 'Failed to parse plan', {
          hasPlan: !!plan,
          hasTasks: !!(plan?.tasks),
          isArray: Array.isArray(plan?.tasks),
          planKeys: plan ? Object.keys(plan) : [],
          outputLength: output.length,
          outputPreview: output.slice(0, 1000)
        })
        throw new Error('Failed to parse plan from Claude output')
      }

      log('runPlanner', 'Plan parsed successfully', { taskCount: plan.tasks.length })

      // Update project with AI-generated display name if available
      if (plan.name) {
        const thread = threadsRepo.getThreadById(threadId)
        if (thread?.projectId) {
          projectsRepo.updateProject(thread.projectId, { name: plan.name })
          log('runPlanner', 'Updated project name', { name: plan.name })
        }
      }

      // Store the plan
      threadsRepo.updateThreadPlan(threadId, JSON.stringify(plan, null, 2))

      // Create tasks in database - first pass: create all tasks
      const taskIdMap = new Map<number, string>()

      for (let i = 0; i < plan.tasks.length; i++) {
        const taskDef = plan.tasks[i]

        // Create task without dependencies first
        const task = tasksRepo.createTask({
          threadId,
          taskType: taskDef.type,
          taskData: taskDef.data || {},
          dependencies: []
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

      // Check if thread was cancelled during planning
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        // Planning completed but thread was cancelled - mark created tasks as cancelled and exit
        const tasks = tasksRepo.getTasksByThreadId(threadId)
        for (const task of tasks) {
          if (task.status === 'pending') {
            tasksRepo.updateTaskStatus(task.id, 'cancelled')
          }
        }
        return
      }

      // Update thread status and start generation
      threadsRepo.updateThreadStatus(threadId, 'generating')

      // Execute all tasks in a single Claude session
      await this.executeAllTasks(threadId, plan, projectPath)

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      debug('runPlanner', 'Error in planning', { errorMessage })
      // Don't overwrite cancelled/planning status - re-planning may be in progress
      const currentThread = threadsRepo.getThreadById(threadId)
      debug('runPlanner', 'Current thread status', { status: currentThread?.status })
      if (currentThread?.status !== 'cancelled' && currentThread?.status !== 'planning') {
        threadsRepo.updateThreadStatus(threadId, 'error')
        this.emit('event', {
          type: 'error',
          threadId,
          message: errorMessage
        } as GenerationEvent)
      } else {
        debug('runPlanner', 'Skipping error status update - thread is cancelled or re-planning')
      }
    }
  }

  private async executeAllTasks(
    threadId: string,
    plan: { tasks?: Array<{ type: string; data?: Record<string, unknown> }> },
    projectPath: string
  ) {
    const tasks = plan.tasks || []
    if (tasks.length === 0) {
      log('executeAllTasks', 'No tasks to execute')
      await this.finalizeProject(threadId, projectPath)
      return
    }

    log('executeAllTasks', 'Starting execution with single Claude session', { taskCount: tasks.length })

    // Mark all tasks as running
    const dbTasks = tasksRepo.getTasksByThreadId(threadId)
    for (const task of dbTasks) {
      if (task.status === 'pending') {
        tasksRepo.updateTaskStatus(task.id, 'running')
      }
    }

    // Build a comprehensive prompt that tells Claude to create all files
    // using subagents for parallel execution
    const fileList = tasks
      .filter(t => t.type === 'create_file' && t.data?.path)
      .map(t => `- ${t.data!.path}: ${t.data!.description || 'No description'}`)
      .join('\n')

    const executionPrompt = `You are building a learning project. Create the following files:

${fileList}

IMPORTANT INSTRUCTIONS:
1. Use the Task tool to create files in PARALLEL - spawn multiple subagents for independent files
2. Each file should have clear, educational comments explaining the code
3. Write production-quality code with proper error handling
4. This is a learning project, so prioritize clarity and education

For efficiency, group independent files and create them in parallel using the Task tool.
For example, spawn 4-6 subagents at once for files that don't depend on each other.

Create all files now. Use the Write tool within each subagent to create files directly.`

    try {
      const startTime = Date.now()
      await this.spawnClaude(threadId, executionPrompt, projectPath)
      const totalTime = Date.now() - startTime

      log('executeAllTasks', 'Claude session completed', { totalTimeMs: totalTime, taskCount: tasks.length })

      // Check if cancelled during execution
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        return
      }

      // Verify files were created and update task statuses
      let allSucceeded = true
      for (const task of dbTasks) {
        if (task.taskType === 'create_file' && task.taskData.path) {
          const filePath = path.join(projectPath, task.taskData.path as string)
          if (fs.existsSync(filePath)) {
            tasksRepo.updateTaskResult(task.id, { completed: true })
            this.emit('event', { type: 'task_complete', threadId, taskId: task.id } as GenerationEvent)
          } else {
            tasksRepo.updateTaskError(task.id, `File not created: ${task.taskData.path}`)
            this.emit('event', { type: 'task_failed', threadId, taskId: task.id } as GenerationEvent)
            allSucceeded = false
          }
        } else {
          // Non-file tasks are considered complete
          tasksRepo.updateTaskResult(task.id, { completed: true })
          this.emit('event', { type: 'task_complete', threadId, taskId: task.id } as GenerationEvent)
        }
      }

      if (allSucceeded) {
        await this.finalizeProject(threadId, projectPath)
      } else {
        // Some files failed - check if we should retry or fail
        const currentThread = threadsRepo.getThreadById(threadId)
        if (currentThread?.status !== 'cancelled') {
          threadsRepo.updateThreadStatus(threadId, 'error')
          this.emit('event', { type: 'error', threadId, message: 'Some files were not created' } as GenerationEvent)
        }
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      logError('executeAllTasks', 'Execution failed', { errorMessage })

      // Mark all running tasks as failed
      const dbTasks = tasksRepo.getTasksByThreadId(threadId)
      for (const task of dbTasks) {
        if (task.status === 'running') {
          tasksRepo.updateTaskError(task.id, errorMessage)
        }
      }

      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        threadsRepo.updateThreadStatus(threadId, 'error')
        this.emit('event', { type: 'error', threadId, message: errorMessage } as GenerationEvent)
      }
    }
  }

  private async finalizeProject(threadId: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread || !thread.projectId) return

    // Check if thread was cancelled before finalization
    if (thread.status === 'cancelled') {
      return
    }

    // Generate lesson file
    const assignedPort = projectsRepo.getAssignedPort(thread.projectId)
    const portNote = assignedPort
      ? `\n   - This project runs on port ${assignedPort} (to avoid conflicts with other projects). Mention this in the running instructions.`
      : ''

    const lessonPrompt = `Based on this project, create a LESSON.md file that teaches the key concepts.
The lesson should:
1. Introduce what the student will learn
2. Walk through the code file by file
3. Explain the key patterns and concepts
4. Include a "Running the Project" section with step-by-step instructions:
   - The project is located at: ${projectPath}
   - Include the exact terminal commands to install dependencies and run the project
   - Mention any prerequisites (Node.js version, etc.)${portNote}
5. Include exercises and challenges
6. Provide a summary

Make it engaging and educational.

First, read the project files to understand what was created, then use the Write tool to create LESSON.md directly.`

    try {
      await this.spawnClaude(threadId, lessonPrompt, projectPath)

      // Check if thread was cancelled during lesson generation
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status === 'cancelled') {
        return
      }

      // Claude creates the file directly - verify it exists
      const lessonPath = path.join(projectPath, 'LESSON.md')

      // Install dependencies if a package manager is detected
      await this.installDependencies(projectPath)

      // Detect project metadata (languages, frameworks, runCommand, etc.)
      const languages = detectLanguages(projectPath)
      const { frameworks, packageManager, runCommand: detectedRunCommand } = detectFrameworksAndPackageManager(projectPath)

      // Append port flag to run command for known frameworks
      let runCommand = detectedRunCommand
      if (runCommand && assignedPort) {
        if (/\b(vite|next)\b/i.test(runCommand)) {
          runCommand = `${runCommand} -- --port ${assignedPort}`
        }
      }

      // Check for test directories
      const testDirs = ['test', 'tests', '__tests__', 'spec']
      const hasTests = testDirs.some(dir => fs.existsSync(path.join(projectPath, dir)))

      const shouldVerify = Boolean(runCommand)

      projectsRepo.updateProject(thread.projectId, {
        lessonFile: fs.existsSync(lessonPath) ? lessonPath : undefined,
        status: 'complete',
        languages,
        frameworks,
        packageManager,
        runCommand,
        hasTests
      })

      if (shouldVerify) {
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
          await this.installDependencies(projectPath)
        }

        projectsRepo.updateProject(thread.projectId, {
          verificationStatus: passed ? 'passed' : 'failed'
        })
      }

      threadsRepo.updateThreadStatus(threadId, 'complete')
      this.emit('event', { type: 'complete', threadId } as GenerationEvent)

    } catch (error) {
      // Don't overwrite cancelled status - it takes precedence over error
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        threadsRepo.updateThreadStatus(threadId, 'error')
      }
    }
  }

  private async installDependencies(projectPath: string): Promise<void> {
    const packageJsonPath = path.join(projectPath, 'package.json')
    if (!fs.existsSync(packageJsonPath)) return

    let installCmd = 'npm install'
    if (fs.existsSync(path.join(projectPath, 'pnpm-lock.yaml'))) {
      installCmd = 'pnpm install'
    } else if (fs.existsSync(path.join(projectPath, 'yarn.lock'))) {
      installCmd = 'yarn install'
    }

    log('installDependencies', `Running ${installCmd}`, { projectPath })

    return new Promise((resolve) => {
      const proc = spawn(installCmd, [], {
        cwd: projectPath,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      proc.on('close', (code) => {
        if (code === 0) {
          log('installDependencies', 'Install succeeded', { projectPath })
        } else {
          logError('installDependencies', `Install exited with code ${code}`, { projectPath })
        }
        resolve()
      })

      proc.on('error', (err) => {
        logError('installDependencies', `Install failed: ${err.message}`, { projectPath })
        resolve()
      })
    })
  }

  private async verifyProject(
    threadId: string,
    projectPath: string,
    projectId: string,
    runCommand: string,
    assignedPort: number | null
  ): Promise<{ passed: boolean; errorOutput: string }> {
    log('verifyProject', 'Starting verification', { threadId, projectId, runCommand })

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
      let failTimer: ReturnType<typeof setTimeout> | null = null

      function finish(passed: boolean) {
        if (resolved) return
        resolved = true
        if (failTimer) clearTimeout(failTimer)
        clearTimeout(timer)
        processManager.removeListener('output', onOutput)
        processManager.removeListener('exit', onExit)
        try { processManager.kill(info.id) } catch { /* ignore */ }
        log('verifyProject', passed ? 'Verification passed' : 'Verification failed', {
          threadId, outputLength: output.length
        })
        resolve({ passed, errorOutput: output.slice(-10000) })
      }

      function onOutput(data: ProcessOutput) {
        if (data.id !== info.id) return
        if (output.length < 50000) {
          output += data.data
        }
        if (VERIFY_SUCCESS_PATTERNS.test(data.data)) {
          finish(true)
        }
        if (data.type === 'stderr' && VERIFY_FAILURE_PATTERNS.test(data.data)) {
          if (!failTimer) {
            failTimer = setTimeout(() => { if (!resolved) finish(false) }, 2000)
          }
        }
      }

      function onExit(data: { id: string; code: number | null; signal: string | null }) {
        if (data.id !== info.id) return
        if (data.code !== 0 && data.code !== null) {
          finish(false)
        } else {
          finish(true)
        }
      }

      processManager.on('output', onOutput)
      processManager.on('exit', onExit)

      const timer = setTimeout(() => finish(true), VERIFY_TIMEOUT_MS)
    })
  }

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

  private spawnClaude(threadId: string, prompt: string, cwd: string): Promise<string> {
    const spawnStartTime = Date.now()
    log('spawnClaude', 'Starting', { threadId, cwd, promptLength: prompt.length })
    debug('spawnClaude', 'Full prompt', { prompt })

    return new Promise((resolve, reject) => {
      let output = ''
      let errorOutput = ''

      // Write prompt to temp file to avoid shell escaping issues
      const tempPromptFile = path.join(os.tmpdir(), `claude-prompt-${threadId}-${Date.now()}.txt`)
      try {
        fs.writeFileSync(tempPromptFile, prompt, 'utf-8')
        debug('spawnClaude', 'Wrote prompt to temp file', { tempPromptFile })
      } catch (err) {
        reject(new Error(`Failed to write prompt file: ${err}`))
        return
      }

      // Use claude CLI with permissions to create files directly
      // Ensure PATH includes common locations for claude binary
      const claudePath = findClaudeBinary()
      debug('spawnClaude', 'Spawning claude process', { claudePath })

      // Use Sonnet for complex tasks (planning, multi-file execution with subagents)
      // The execution phase needs Sonnet to properly coordinate Task tool usage
      debug('spawnClaude', 'Using default model (sonnet)')

      const proc = spawn(claudePath, [
        '-p',  // Print mode - non-interactive, faster
        '--dangerously-skip-permissions',
        '--output-format', 'text'
      ], {
        cwd,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: `${process.env.PATH}:${process.env.HOME}/.local/bin:/usr/local/bin`
        }
      })

      // Write prompt to stdin and close it
      proc.stdin?.write(prompt)
      proc.stdin?.end()

      const pid = proc.pid
      // Track process in set for this thread
      if (!this.activeProcesses.has(threadId)) {
        this.activeProcesses.set(threadId, new Set())
      }
      this.activeProcesses.get(threadId)!.add(proc)
      const spawnTime = Date.now() - spawnStartTime
      log('spawnClaude', 'Process spawned', { pid, spawnTimeMs: spawnTime, activeCount: this.activeProcesses.get(threadId)!.size })

      let firstDataTime: number | null = null
      proc.stdout?.on('data', (data: Buffer) => {
        if (!firstDataTime) {
          firstDataTime = Date.now() - spawnStartTime
          debug('spawnClaude', 'First stdout data received', { pid, timeToFirstDataMs: firstDataTime })
        }
        output += data.toString()
      })

      proc.stderr?.on('data', (data: Buffer) => {
        errorOutput += data.toString()
        debug('spawnClaude', 'stderr data', { pid, data: data.toString().slice(0, 200) })
      })

      proc.on('close', (code) => {
        const totalTime = Date.now() - spawnStartTime
        log('spawnClaude', 'Process closed', { pid, code, outputLength: output.length, errorLength: errorOutput.length, totalTimeMs: totalTime })
        debug('spawnClaude', 'Full output', { output })
        if (errorOutput) {
          debug('spawnClaude', 'Full stderr', { errorOutput })
        }

        // Clean up temp file
        try {
          if (fs.existsSync(tempPromptFile)) {
            fs.unlinkSync(tempPromptFile)
          }
        } catch {
          // Ignore cleanup errors
        }

        // Remove this process from the set
        const processSet = this.activeProcesses.get(threadId)
        if (processSet) {
          processSet.delete(proc)
          if (processSet.size === 0) {
            this.activeProcesses.delete(threadId)
          }
        }

        if (code === 0) {
          resolve(output)
        } else {
          logError('spawnClaude', 'Process failed', { pid, code, errorOutput: errorOutput.slice(0, 500) })
          reject(new Error(errorOutput || `Claude exited with code ${code}`))
        }
      })

      proc.on('error', (err) => {
        logError('spawnClaude', 'Process error', { pid, error: err.message })

        // Clean up temp file
        try {
          if (fs.existsSync(tempPromptFile)) {
            fs.unlinkSync(tempPromptFile)
          }
        } catch {
          // Ignore cleanup errors
        }

        // Remove this process from the set
        const processSet = this.activeProcesses.get(threadId)
        if (processSet) {
          processSet.delete(proc)
          if (processSet.size === 0) {
            this.activeProcesses.delete(threadId)
          }
        }
        reject(err)
      })
    })
  }

  private extractJsonFromOutput(output: string): Record<string, unknown> | null {
    // Try multiple strategies to find valid JSON

    // Strategy 1: Look for JSON code blocks (```json ... ```)
    const codeBlockMatch = output.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/)
    if (codeBlockMatch) {
      try {
        const parsed = JSON.parse(codeBlockMatch[1])
        debug('extractJsonFromOutput', 'Extracted from code block')
        return parsed
      } catch {
        // Continue to next strategy
      }
    }

    // Strategy 2: Find all potential JSON objects and try to parse each
    // Look for objects that start with {"name" or {"tasks" (expected plan structure)
    const planPatterns = [
      /\{\s*"name"\s*:[\s\S]*?"tasks"\s*:\s*\[[\s\S]*?\]\s*\}/,
      /\{\s*"tasks"\s*:\s*\[[\s\S]*?\]\s*\}/
    ]

    for (const pattern of planPatterns) {
      const match = output.match(pattern)
      if (match) {
        try {
          const parsed = JSON.parse(match[0])
          debug('extractJsonFromOutput', 'Extracted using plan pattern')
          return parsed
        } catch {
          // Continue to next pattern
        }
      }
    }

    // Strategy 3: Try to find balanced braces by counting
    const firstBrace = output.indexOf('{')
    if (firstBrace === -1) return null

    let depth = 0
    let inString = false
    let escape = false

    for (let i = firstBrace; i < output.length; i++) {
      const char = output[i]

      if (escape) {
        escape = false
        continue
      }

      if (char === '\\' && inString) {
        escape = true
        continue
      }

      if (char === '"' && !escape) {
        inString = !inString
        continue
      }

      if (!inString) {
        if (char === '{') depth++
        else if (char === '}') {
          depth--
          if (depth === 0) {
            const jsonStr = output.slice(firstBrace, i + 1)
            try {
              const parsed = JSON.parse(jsonStr)
              debug('extractJsonFromOutput', 'Extracted using balanced brace matching')
              return parsed
            } catch {
              // Try next potential JSON object
              break
            }
          }
        }
      }
    }

    // Strategy 4: Fallback to greedy regex (original behavior)
    const jsonMatch = output.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null

    try {
      return JSON.parse(jsonMatch[0])
    } catch {
      debug('extractJsonFromOutput', 'All extraction strategies failed', {
        outputPreview: output.slice(0, 500)
      })
      return null
    }
  }

  cancelGeneration(threadId: string) {
    const processSet = this.activeProcesses.get(threadId)
    if (processSet) {
      for (const proc of processSet) {
        proc.kill('SIGTERM')
      }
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

  async handleUserGuidance(threadId: string) {
    debug('handleUserGuidance', 'Received user guidance', { threadId })

    // Emit replanning event
    this.emit('event', { type: 'replanning', threadId } as GenerationEvent)

    // Cancel current work - kill all active processes for this thread
    const processSet = this.activeProcesses.get(threadId)
    if (processSet && processSet.size > 0) {
      debug('handleUserGuidance', 'Killing active processes', { count: processSet.size })
      for (const proc of processSet) {
        proc.kill('SIGTERM')
      }
      this.activeProcesses.delete(threadId)
    } else {
      debug('handleUserGuidance', 'No active processes to kill')
    }

    // Mark running/pending/failed tasks as cancelled (clear slate for replan)
    const tasks = tasksRepo.getTasksByThreadId(threadId)
    debug('handleUserGuidance', 'Cancelling tasks', { taskCount: tasks.length })
    for (const task of tasks) {
      if (task.status === 'running' || task.status === 'pending' || task.status === 'failed') {
        tasksRepo.updateTaskStatus(task.id, 'cancelled')
      }
    }

    // Get thread and project info
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) {
      debug('handleUserGuidance', 'Thread not found, returning early')
      return
    }

    debug('handleUserGuidance', 'Thread state', {
      projectId: thread.projectId,
      status: thread.status
    })

    // Update status to planning
    threadsRepo.updateThreadStatus(threadId, 'planning')

    // Get project path - create project if it doesn't exist yet
    let projectPath: string
    if (thread.projectId) {
      const project = projectsRepo.getProjectById(thread.projectId)
      if (project) {
        projectPath = project.path
        debug('handleUserGuidance', 'Using existing project', { projectPath })
      } else {
        // Project was deleted, create new one
        debug('handleUserGuidance', 'Project was deleted, creating new one')
        projectPath = this.createNewProject(threadId, thread.userPrompt)
      }
    } else {
      // No project yet (user sent guidance during initial planning)
      // Create the project now so we can re-plan with their feedback
      debug('handleUserGuidance', 'No project yet, creating one')
      projectPath = this.createNewProject(threadId, thread.userPrompt)
    }

    // Small delay to ensure old process is fully terminated
    debug('handleUserGuidance', 'Waiting for old process cleanup')
    await new Promise(resolve => setTimeout(resolve, 100))

    // Re-run planner with all context
    debug('handleUserGuidance', 'Starting runPlannerWithGuidance', { projectPath })
    await this.runPlannerWithGuidance(threadId, projectPath)
    debug('handleUserGuidance', 'Completed')
  }

  private async runPlannerWithGuidance(threadId: string, projectPath: string) {
    debug('runPlannerWithGuidance', 'Starting', { threadId, projectPath })

    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) {
      debug('runPlannerWithGuidance', 'Thread not found, returning')
      return
    }

    // Get all user messages for context
    const messages = messagesRepo.getUserMessagesByThreadId(threadId)
    debug('runPlannerWithGuidance', 'Got user messages', { messageCount: messages.length })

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

CRITICAL: Output ONLY a valid JSON object with no additional text before or after. Do not include explanations, markdown formatting, or code blocks. Just the raw JSON object with this structure:
{
  "name": "A descriptive, human-readable project title (e.g., 'React Counter with State Management')",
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
      debug('runPlannerWithGuidance', 'Spawning Claude for planning')
      const output = await this.spawnClaude(threadId, plannerPrompt, projectPath)
      debug('runPlannerWithGuidance', 'Claude returned', { outputLength: output.length })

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
        logError('runPlannerWithGuidance', 'Failed to parse plan', {
          hasPlan: !!plan,
          hasTasks: !!(plan?.tasks),
          isArray: Array.isArray(plan?.tasks),
          planKeys: plan ? Object.keys(plan) : [],
          outputLength: output.length,
          outputPreview: output.slice(0, 1000)
        })
        throw new Error('Failed to parse plan from Claude output')
      }

      debug('runPlannerWithGuidance', 'Plan parsed successfully', { taskCount: plan.tasks.length })

      // Update project with AI-generated display name if available
      if (plan.name) {
        const thread = threadsRepo.getThreadById(threadId)
        if (thread?.projectId) {
          projectsRepo.updateProject(thread.projectId, { name: plan.name })
          debug('runPlannerWithGuidance', 'Updated project name', { name: plan.name })
        }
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

      // Execute all tasks in a single Claude session
      await this.executeAllTasks(threadId, plan, projectPath)

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      debug('runPlannerWithGuidance', 'Error occurred', { errorMessage, error: String(error) })
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        debug('runPlannerWithGuidance', 'Setting thread status to error')
        threadsRepo.updateThreadStatus(threadId, 'error')
        this.emit('event', {
          type: 'error',
          threadId,
          message: errorMessage
        } as GenerationEvent)
      } else {
        debug('runPlannerWithGuidance', 'Thread was cancelled, not setting error status')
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

  getActiveGenerations(): string[] {
    return Array.from(this.activeProcesses.keys()).filter(
      threadId => this.activeProcesses.get(threadId)!.size > 0
    )
  }

  async fixProjectErrors(projectId: string, errorOutput: string): Promise<void> {
    const project = projectsRepo.getProjectById(projectId)
    if (!project) throw new Error('Project not found')
    if (!project.runCommand) throw new Error('Project has no run command')

    let threadId = project.generationThreadId
    if (!threadId) {
      const thread = threadsRepo.createThread(
        `Fix runtime errors for project: ${project.name}`,
        projectId
      )
      threadId = thread.id
      projectsRepo.updateProject(projectId, { generationThreadId: threadId })
    }

    const thread = threadsRepo.getThreadById(threadId)!
    if (['planning', 'generating', 'verifying'].includes(thread.status)) {
      throw new Error('Generation already in progress for this project')
    }

    const lastLines = errorOutput.split('\n').slice(-200).join('\n')
    messagesRepo.createMessage({
      threadId,
      role: 'system',
      content: `Runtime error detected:\n\`\`\`\n${lastLines}\n\`\`\``
    })

    threadsRepo.updateThreadStatus(threadId, 'generating')
    this.emit('event', { type: 'fix_started', threadId } as GenerationEvent)
    projectsRepo.updateProject(projectId, { verificationStatus: null })

    try {
      await this.fixWithClaude(threadId, project.path, errorOutput)
      await this.installDependencies(project.path)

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
}

export const generationService = new GenerationService()
