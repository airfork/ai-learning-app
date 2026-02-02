import type { Project, Settings } from './database'

export interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

export interface ProcessRecord {
  id: string
  projectId: string
  pid: number | null
  command: string
  cwd: string
  startedAt: string | null
  status: 'running' | 'stopped' | 'crashed'
  port: number | null
  logFile: string | null
  stoppedAt: string | null
  exitCode: number | null
  createdAt: string
  updatedAt: string
}

export interface ProcessStartResult {
  id: string
  managerId: string
  pid: number
  status: string
}

export interface GenerationThread {
  id: string
  projectId: string | null
  userPrompt: string
  status: 'planning' | 'generating' | 'verifying' | 'reviewing' | 'complete' | 'needs_review' | 'error' | 'cancelled'
  plan: string | null
  currentTaskId: string | null
  iterationCount: number
  qualityScore: number | null
  createdAt: string
  updatedAt: string
}

export interface GenerationTask {
  id: string
  threadId: string
  taskType: string
  taskData: Record<string, unknown>
  dependencies: string[]
  status: 'pending' | 'running' | 'complete' | 'failed' | 'cancelled'
  result: Record<string, unknown> | null
  error: string | null
  iteration: number
  createdAt: string
  updatedAt: string
}

export interface GenerationMessage {
  id: string
  threadId: string
  role: 'user' | 'system'
  content: string
  createdAt: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

export interface ChatHistory {
  projectId: string
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}

export interface LearningProgress {
  id: string
  projectId: string
  viewedAt: string | null
  lessonCompleted: boolean
  conceptsExposed: string[]
  timeSpent: number
  chatHistoryPath: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface ProgressStats {
  totalTimeSpent: number
  totalConcepts: string[]
  completedLessons: number
}

declare global {
  interface Window {
    electronAPI: {
      platform: string
      getProjects: () => Promise<Project[]>
      getProject: (id: string) => Promise<Project | null>
      createProject: (data: { path: string; name: string }) => Promise<Project>
      updateProject: (id: string, data: Partial<Project>) => Promise<Project>
      deleteProject: (id: string) => Promise<void>
      deleteProjectWithFiles: (id: string, deleteFiles: boolean) => Promise<{
        success: boolean
        filesDeleted: boolean
        error?: string
      }>
      getSettings: () => Promise<Settings>
      updateSettings: (updates: Partial<Settings>) => Promise<Settings>
      selectDirectory: () => Promise<string | null>
      scanDirectory: (path: string) => Promise<{
        name: string
        path: string
        languages: string[]
        frameworks: string[]
        hasTests: boolean
        packageManager: string | null
        runCommand: string | null
      }[]>
      syncProjects: (path: string) => Promise<{ added: string[]; total: number }>
      getFileTree: (path: string) => Promise<FileNode[]>
      readFile: (path: string) => Promise<string>
      fileExists: (path: string) => Promise<boolean>
      getHomePath: () => Promise<string>
      openExternal: (url: string) => Promise<void>

      // Process management
      startProcess: (projectId: string, command: string, cwd: string) => Promise<ProcessStartResult>
      stopProcess: (id: string) => Promise<{ success: boolean; error?: string }>
      getRunningProcesses: () => Promise<ProcessRecord[]>
      getProcessesByProject: (projectId: string) => Promise<ProcessRecord[]>
      isProjectRunning: (projectId: string) => Promise<boolean>
      getProcessById: (id: string) => Promise<ProcessRecord | null>
      getRunLog(runId: string): Promise<string | null>
      getAllProcessesByProject(projectId: string): Promise<ProcessRecord[]>
      getProjectsWithRuns(): Promise<Array<{
        project: import('./database').Project
        latestRun: ProcessRecord | null
        activeRun: ProcessRecord | null
      }>>

      // Process event listeners
      onProcessOutput: (callback: (output: { id: string; type: string; data: string }) => void) => () => void
      onProcessExit: (callback: (data: { id: string; code: number | null; signal: string | null }) => void) => () => void
      onProcessError: (callback: (data: { id: string; error: string }) => void) => () => void

      // Generation threads
      getGenerationThreads: () => Promise<GenerationThread[]>
      getGenerationThread: (id: string) => Promise<GenerationThread | null>
      getActiveGenerationThreads: () => Promise<GenerationThread[]>
      createGenerationThread: (userPrompt: string, projectId?: string) => Promise<GenerationThread>
      updateGenerationThreadStatus: (id: string, status: GenerationThread['status']) => Promise<GenerationThread | null>
      deleteGenerationThread: (id: string) => Promise<void>

      // Generation tasks
      getGenerationTasks: (threadId: string) => Promise<GenerationTask[]>
      getGenerationTask: (id: string) => Promise<GenerationTask | null>
      getNextGenerationTask: (threadId: string) => Promise<GenerationTask | null>
      getRunningGenerationTasks: () => Promise<GenerationTask[]>
      createGenerationTask: (data: {
        threadId: string
        taskType: string
        taskData: Record<string, unknown>
        dependencies?: string[]
      }) => Promise<GenerationTask>
      completeGenerationTask: (id: string, result: Record<string, unknown>) => Promise<GenerationTask | null>
      failGenerationTask: (id: string, error: string) => Promise<GenerationTask | null>
      retryGenerationTask: (id: string) => Promise<GenerationTask | null>
      areAllTasksComplete: (threadId: string) => Promise<boolean>

      // Generation control
      startGeneration: (threadId: string) => Promise<{ success: boolean; error?: string }>
      cancelGeneration: (threadId: string) => Promise<{ success: boolean }>
      fixProjectErrors: (projectId: string, errorOutput: string) => Promise<{ success: boolean; error?: string }>
      getActiveGenerations: () => Promise<string[]>

      // Generation messages
      getGenerationMessages: (threadId: string) => Promise<GenerationMessage[]>
      sendGenerationMessage: (threadId: string, content: string) => Promise<{ message: GenerationMessage; replanning: boolean }>

      // Generation event listener
      onGenerationEvent: (callback: (event: {
        type: string
        threadId: string
        taskId?: string
        message?: string
        data?: Record<string, unknown>
      }) => void) => () => void

      // Chat
      getChatHistory: (projectId: string) => Promise<ChatHistory>
      sendChatMessage: (projectId: string, projectPath: string, message: string) => Promise<ChatMessage>
      clearChatHistory: (projectId: string) => Promise<{ success: boolean }>

      // Learning Progress
      getProgressByProject: (projectId: string) => Promise<LearningProgress | null>
      getAllProgress: () => Promise<LearningProgress[]>
      getRecentlyViewed: (limit?: number) => Promise<LearningProgress[]>
      recordView: (projectId: string) => Promise<LearningProgress>
      addTimeSpent: (projectId: string, seconds: number) => Promise<LearningProgress>
      markLessonComplete: (projectId: string, completed: boolean) => Promise<LearningProgress>
      addConceptExposed: (projectId: string, concept: string) => Promise<LearningProgress>
      updateProgressNotes: (projectId: string, notes: string) => Promise<LearningProgress>
      getProgressStats: () => Promise<ProgressStats>
    }
  }
}

export {}
