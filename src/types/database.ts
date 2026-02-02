export interface Project {
  id: string
  path: string
  name: string
  status: 'pending' | 'generating' | 'complete' | 'needs_review' | 'error'
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
  assignedPort: number | null
  verificationStatus: 'passed' | 'failed' | null
  concepts: string[]
  patterns: string[]
  domain: string | null
  complexity: number | null
  prerequisites: string[]
  teaches: string[]
  summary: string | null
  lessonFile: string | null
  keyFiles: string[]
  readingOrder: string[]
  generatedAt: string | null
  lastIndexed: string | null
  generationThreadId: string | null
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

export interface ProcessEntry {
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

export interface Settings {
  projectsDirectory: string
  maxParallelGenerators: number
  maxIterationsPerTask: number
  qualityThreshold: number
  maxTasksPerProject: number
  embeddingStrategy: 'local' | 'codex' | 'hybrid'
  refreshIntervalMinutes: number
}
