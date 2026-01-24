import { spawn, ChildProcess } from 'child_process'
import { EventEmitter } from 'events'
import * as threadsRepo from '../database/repositories/generation-threads'
import * as tasksRepo from '../database/repositories/generation-tasks'
import * as settingsRepo from '../database/repositories/settings'
import * as projectsRepo from '../database/repositories/projects'
import * as messagesRepo from '../database/repositories/generation-messages'
import path from 'path'
import fs from 'fs'
import os from 'os'

export interface GenerationEvent {
  type: 'planning' | 'task_start' | 'task_complete' | 'task_failed' | 'complete' | 'error' | 'cancelled' | 'replanning' | 'plan_updated'
  threadId: string
  taskId?: string
  message?: string
  data?: Record<string, unknown>
}

class GenerationService extends EventEmitter {
  private activeProcesses: Map<string, ChildProcess> = new Map()
  private workerCount = 0
  private maxWorkers = 2

  async initialize() {
    const settings = settingsRepo.getAllSettings()
    this.maxWorkers = settings.maxParallelGenerators || 2
  }

  async startGeneration(threadId: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) {
      throw new Error(`Thread ${threadId} not found`)
    }

    // Update status to planning
    threadsRepo.updateThreadStatus(threadId, 'planning')
    this.emit('event', { type: 'planning', threadId } as GenerationEvent)

    let projectPath: string

    // Check if thread already has a project
    if (thread.projectId) {
      const existingProject = projectsRepo.getProjectById(thread.projectId)
      if (existingProject) {
        projectPath = existingProject.path

        // Reset project status for regeneration
        projectsRepo.updateProject(existingProject.id, { status: 'generating' })

        // Clear existing tasks for this thread (they'll be regenerated)
        tasksRepo.deleteTasksByThreadId(threadId)
      } else {
        // Project was deleted, create new one
        projectPath = this.createNewProject(threadId, thread.userPrompt)
      }
    } else {
      // No existing project, create new one
      projectPath = this.createNewProject(threadId, thread.userPrompt)
    }

    // Start the planning phase
    await this.runPlanner(threadId, thread.userPrompt, projectPath)
  }

  private createNewProject(threadId: string, userPrompt: string): string {
    const settings = settingsRepo.getAllSettings()
    const projectsDir = settings.projectsDirectory || path.join(os.homedir(), 'AILearningProjects')
    const projectName = this.generateProjectName(userPrompt)
    const projectPath = path.join(projectsDir, projectName)

    try {
      if (!fs.existsSync(projectPath)) {
        fs.mkdirSync(projectPath, { recursive: true })
      }
    } catch (error) {
      throw new Error(`Failed to create directory ${projectPath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    const project = projectsRepo.createProject({
      path: projectPath,
      name: projectName
    })

    // Link thread to project
    threadsRepo.updateThreadProjectId(threadId, project.id)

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
    const plannerPrompt = `You are creating a learning project for a student.
The student wants to learn from: "${userPrompt}"

Create a detailed project plan that includes:
1. Project structure and files to create
2. Key concepts that will be taught
3. Step-by-step implementation tasks

Output your plan as a JSON object with this structure:
{
  "name": "project name",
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
        throw new Error('Failed to parse plan from Claude output')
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

      // Start processing tasks
      this.processNextTask(threadId, projectPath)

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
  }

  private async processNextTask(threadId: string, projectPath: string) {
    const settings = settingsRepo.getAllSettings()
    const maxIterations = settings.maxIterationsPerTask || 3

    while (true) {
      // Short-circuit if thread was cancelled
      const thread = threadsRepo.getThreadById(threadId)
      if (thread?.status === 'cancelled') {
        break
      }

      const nextTask = tasksRepo.getNextExecutableTask(threadId)

      if (!nextTask) {
        // Check if all tasks are complete
        if (tasksRepo.areAllTasksComplete(threadId)) {
          await this.finalizeProject(threadId, projectPath)
        } else if (tasksRepo.hasFailedTasks(threadId)) {
          // Don't overwrite cancelled status - it takes precedence over error
          const currentThread = threadsRepo.getThreadById(threadId)
          if (currentThread?.status !== 'cancelled') {
            threadsRepo.updateThreadStatus(threadId, 'error')
          }
        }
        break
      }

      // Check iteration limit - but don't overwrite cancelled status
      if (nextTask.iteration >= maxIterations) {
        const freshTask = tasksRepo.getTaskById(nextTask.id)
        if (freshTask?.status !== 'cancelled') {
          tasksRepo.updateTaskError(nextTask.id, `Exceeded max iterations (${maxIterations})`)
        }
        continue
      }

      // Mark task as running
      tasksRepo.updateTaskStatus(nextTask.id, 'running')
      threadsRepo.updateThreadCurrentTask(threadId, nextTask.id)

      this.emit('event', {
        type: 'task_start',
        threadId,
        taskId: nextTask.id
      } as GenerationEvent)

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
    }
  }

  private async executeTask(
    threadId: string,
    task: tasksRepo.GenerationTask,
    projectPath: string
  ) {
    const taskPrompt = this.buildTaskPrompt(task)
    const output = await this.spawnClaude(threadId, taskPrompt, projectPath)

    if (task.taskType === 'create_file' && task.taskData.path) {
      const normalizedPath = path.normalize(task.taskData.path as string)
      if (normalizedPath.startsWith('..') || path.isAbsolute(normalizedPath)) {
        throw new Error(`Invalid file path: ${task.taskData.path}`)
      }

      const filePath = path.join(projectPath, normalizedPath)

      const resolvedPath = path.resolve(filePath)
      const resolvedProjectPath = path.resolve(projectPath)
      if (!resolvedPath.startsWith(resolvedProjectPath + path.sep)) {
        throw new Error(`Path traversal detected: ${task.taskData.path}`)
      }

      const fileDir = path.dirname(filePath)

      try {
        if (!fs.existsSync(fileDir)) {
          fs.mkdirSync(fileDir, { recursive: true })
        }
      } catch (error) {
        throw new Error(`Failed to create directory ${fileDir}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }

      const content = this.extractCodeFromOutput(output, filePath)
      try {
        fs.writeFileSync(filePath, content, 'utf-8')
      } catch (error) {
        throw new Error(`Failed to write file ${filePath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }
    } else if (task.taskType === 'create_readme') {
      const readmePath = path.join(projectPath, 'README.md')
      try {
        fs.writeFileSync(readmePath, output.trim(), 'utf-8')
      } catch (error) {
        throw new Error(`Failed to write file ${readmePath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }
    } else if (task.taskType === 'create_lesson') {
      const lessonPath = path.join(projectPath, 'LESSON.md')
      try {
        fs.writeFileSync(lessonPath, output.trim(), 'utf-8')
      } catch (error) {
        throw new Error(`Failed to write file ${lessonPath}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }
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

  private buildTaskPrompt(task: tasksRepo.GenerationTask): string {
    switch (task.taskType) {
      case 'create_file':
        return `Create the file at path "${task.taskData.path}" with the following purpose: ${task.taskData.description}

Write production-quality code with:
- Clear comments explaining key concepts
- Proper error handling
- Good coding practices

This is for a learning project, so include educational comments explaining what the code does.

IMPORTANT: Output ONLY the file content wrapped in a markdown code block. Do not include any other text before or after the code block.`

      case 'create_readme':
        return `Create a comprehensive README.md that includes:
- Project title and description
- Setup instructions
- How to run the project
- Key concepts covered
- Learning objectives

Output ONLY the content in markdown format.`

      case 'create_lesson':
        return `Create a LESSON.md file that teaches the concepts in this project:
- Start with an introduction to what will be learned
- Explain each key concept with examples from the code
- Include exercises for the learner
- End with a summary and next steps

Output ONLY the content in markdown format.`

      default:
        return `Execute this task: ${task.taskType}
Data: ${JSON.stringify(task.taskData, null, 2)}`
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
    const lessonPrompt = `Based on this project, create a LESSON.md file that teaches the key concepts.
The lesson should:
1. Introduce what the student will learn
2. Walk through the code file by file
3. Explain the key patterns and concepts
4. Include exercises and challenges
5. Provide a summary

Make it engaging and educational.`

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

    } catch (error) {
      // Don't overwrite cancelled status - it takes precedence over error
      const currentThread = threadsRepo.getThreadById(threadId)
      if (currentThread?.status !== 'cancelled') {
        threadsRepo.updateThreadStatus(threadId, 'error')
      }
    }
  }

  private spawnClaude(threadId: string, prompt: string, cwd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      let output = ''
      let errorOutput = ''

      // Use claude CLI with print mode for non-interactive use
      const proc = spawn('claude', ['-p', prompt, '--output-format', 'text'], {
        cwd,
        shell: false,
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

  private extractJsonFromOutput(output: string): Record<string, unknown> | null {
    // Try to find JSON in the output
    const jsonMatch = output.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null

    try {
      return JSON.parse(jsonMatch[0])
    } catch {
      return null
    }
  }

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

  async handleUserGuidance(threadId: string) {
    // Emit replanning event
    this.emit('event', { type: 'replanning', threadId } as GenerationEvent)

    // Cancel current work
    const proc = this.activeProcesses.get(threadId)
    if (proc) {
      proc.kill('SIGTERM')
      this.activeProcesses.delete(threadId)
    }

    // Mark running/pending tasks as cancelled
    const tasks = tasksRepo.getTasksByThreadId(threadId)
    for (const task of tasks) {
      if (task.status === 'running' || task.status === 'pending') {
        tasksRepo.updateTaskStatus(task.id, 'cancelled')
      }
    }

    // Get thread and project info
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) return

    // Update status to planning
    threadsRepo.updateThreadStatus(threadId, 'planning')

    // Get project path - create project if it doesn't exist yet
    let projectPath: string
    if (thread.projectId) {
      const project = projectsRepo.getProjectById(thread.projectId)
      if (project) {
        projectPath = project.path
      } else {
        // Project was deleted, create new one
        projectPath = this.createNewProject(threadId, thread.userPrompt)
      }
    } else {
      // No project yet (user sent guidance during initial planning)
      // Create the project now so we can re-plan with their feedback
      projectPath = this.createNewProject(threadId, thread.userPrompt)
    }

    // Re-run planner with all context
    await this.runPlannerWithGuidance(threadId, projectPath)
  }

  private async runPlannerWithGuidance(threadId: string, projectPath: string) {
    const thread = threadsRepo.getThreadById(threadId)
    if (!thread) return

    // Get all user messages for context
    const messages = messagesRepo.getUserMessagesByThreadId(threadId)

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

Output your plan as a JSON object with this structure:
{
  "name": "project name",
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
        throw new Error('Failed to parse plan from Claude output')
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
      this.processNextTask(threadId, projectPath)

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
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
    return Array.from(this.activeProcesses.keys())
  }
}

export const generationService = new GenerationService()
