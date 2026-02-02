const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,

  getProjects: () => ipcRenderer.invoke('db:projects:getAll'),
  getProject: (id: string) => ipcRenderer.invoke('db:projects:getById', id),
  createProject: (data: { path: string; name: string }) => ipcRenderer.invoke('db:projects:create', data),
  updateProject: (id: string, data: Record<string, unknown>) => ipcRenderer.invoke('db:projects:update', id, data),
  deleteProject: (id: string) => ipcRenderer.invoke('db:projects:delete', id),
  deleteProjectWithFiles: (id: string, deleteFiles: boolean) =>
    ipcRenderer.invoke('db:projects:deleteWithFiles', id, deleteFiles),

  getSettings: () => ipcRenderer.invoke('db:settings:getAll'),
  updateSettings: (updates: Record<string, string | number>) => ipcRenderer.invoke('db:settings:update', updates),

  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),

  scanDirectory: (path: string) => ipcRenderer.invoke('scanner:scan', path),
  syncProjects: (path: string) => ipcRenderer.invoke('scanner:syncProjects', path),

  getFileTree: (path: string) => ipcRenderer.invoke('fs:getFileTree', path),
  readFile: (path: string) => ipcRenderer.invoke('fs:readFile', path),
  fileExists: (path: string) => ipcRenderer.invoke('fs:fileExists', path),

  getHomePath: () => ipcRenderer.invoke('app:getHomePath'),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),

  // Process management
  startProcess: (projectId: string, command: string, cwd: string) =>
    ipcRenderer.invoke('process:start', projectId, command, cwd),
  stopProcess: (id: string) => ipcRenderer.invoke('process:stop', id),
  getRunningProcesses: () => ipcRenderer.invoke('process:getRunning'),
  getProcessesByProject: (projectId: string) => ipcRenderer.invoke('process:getByProject', projectId),
  isProjectRunning: (projectId: string) => ipcRenderer.invoke('process:isProjectRunning', projectId),
  getProcessById: (id: string) => ipcRenderer.invoke('process:getById', id),
  getRunLog: (runId: string) => ipcRenderer.invoke('process:getRunLog', runId),
  getAllProcessesByProject: (projectId: string) => ipcRenderer.invoke('process:getAllByProject', projectId),
  getProjectsWithRuns: () => ipcRenderer.invoke('process:getProjectsWithRuns'),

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

  // Generation threads
  getGenerationThreads: () => ipcRenderer.invoke('generation:threads:getAll'),
  getGenerationThread: (id: string) => ipcRenderer.invoke('generation:threads:getById', id),
  getActiveGenerationThreads: () => ipcRenderer.invoke('generation:threads:getActive'),
  createGenerationThread: (userPrompt: string, projectId?: string) =>
    ipcRenderer.invoke('generation:threads:create', userPrompt, projectId),
  updateGenerationThreadStatus: (id: string, status: string) =>
    ipcRenderer.invoke('generation:threads:updateStatus', id, status),
  deleteGenerationThread: (id: string) => ipcRenderer.invoke('generation:threads:delete', id),

  // Generation tasks
  getGenerationTasks: (threadId: string) => ipcRenderer.invoke('generation:tasks:getByThread', threadId),
  getGenerationTask: (id: string) => ipcRenderer.invoke('generation:tasks:getById', id),
  getNextGenerationTask: (threadId: string) => ipcRenderer.invoke('generation:tasks:getNext', threadId),
  getRunningGenerationTasks: () => ipcRenderer.invoke('generation:tasks:getRunning'),
  createGenerationTask: (data: {
    threadId: string
    taskType: string
    taskData: Record<string, unknown>
    dependencies?: string[]
  }) => ipcRenderer.invoke('generation:tasks:create', data),
  completeGenerationTask: (id: string, result: Record<string, unknown>) =>
    ipcRenderer.invoke('generation:tasks:complete', id, result),
  failGenerationTask: (id: string, error: string) =>
    ipcRenderer.invoke('generation:tasks:fail', id, error),
  retryGenerationTask: (id: string) => ipcRenderer.invoke('generation:tasks:retry', id),
  areAllTasksComplete: (threadId: string) => ipcRenderer.invoke('generation:tasks:areAllComplete', threadId),

  // Generation control
  startGeneration: (threadId: string) => ipcRenderer.invoke('generation:start', threadId),
  cancelGeneration: (threadId: string) => ipcRenderer.invoke('generation:cancel', threadId),
  fixProjectErrors: (projectId: string, errorOutput: string) =>
    ipcRenderer.invoke('generation:fixErrors', projectId, errorOutput),
  getActiveGenerations: () => ipcRenderer.invoke('generation:getActive'),

  // Generation messages
  getGenerationMessages: (threadId: string) => ipcRenderer.invoke('generation:messages:getByThread', threadId),
  sendGenerationMessage: (threadId: string, content: string) =>
    ipcRenderer.invoke('generation:messages:send', threadId, content),

  // Generation event listener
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

  // Chat
  getChatHistory: (projectId: string) => ipcRenderer.invoke('chat:getHistory', projectId),
  sendChatMessage: (projectId: string, projectPath: string, message: string) =>
    ipcRenderer.invoke('chat:sendMessage', projectId, projectPath, message),
  clearChatHistory: (projectId: string) => ipcRenderer.invoke('chat:clearHistory', projectId),

  // Learning Progress
  getProgressByProject: (projectId: string) => ipcRenderer.invoke('progress:getByProject', projectId),
  getAllProgress: () => ipcRenderer.invoke('progress:getAll'),
  getRecentlyViewed: (limit?: number) => ipcRenderer.invoke('progress:getRecentlyViewed', limit),
  recordView: (projectId: string) => ipcRenderer.invoke('progress:recordView', projectId),
  addTimeSpent: (projectId: string, seconds: number) => ipcRenderer.invoke('progress:addTime', projectId, seconds),
  markLessonComplete: (projectId: string, completed: boolean) => ipcRenderer.invoke('progress:markLessonComplete', projectId, completed),
  addConceptExposed: (projectId: string, concept: string) => ipcRenderer.invoke('progress:addConcept', projectId, concept),
  updateProgressNotes: (projectId: string, notes: string) => ipcRenderer.invoke('progress:updateNotes', projectId, notes),
  getProgressStats: () => ipcRenderer.invoke('progress:getStats')
})
