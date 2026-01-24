const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,

  getProjects: () => ipcRenderer.invoke('db:projects:getAll'),
  getProject: (id: string) => ipcRenderer.invoke('db:projects:getById', id),
  createProject: (data: { path: string; name: string }) => ipcRenderer.invoke('db:projects:create', data),
  updateProject: (id: string, data: Record<string, unknown>) => ipcRenderer.invoke('db:projects:update', id, data),
  deleteProject: (id: string) => ipcRenderer.invoke('db:projects:delete', id),

  getSettings: () => ipcRenderer.invoke('db:settings:getAll'),
  updateSettings: (updates: Record<string, string | number>) => ipcRenderer.invoke('db:settings:update', updates),

  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),

  scanDirectory: (path: string) => ipcRenderer.invoke('scanner:scan', path),
  syncProjects: (path: string) => ipcRenderer.invoke('scanner:syncProjects', path),

  getFileTree: (path: string) => ipcRenderer.invoke('fs:getFileTree', path),
  readFile: (path: string) => ipcRenderer.invoke('fs:readFile', path),
  fileExists: (path: string) => ipcRenderer.invoke('fs:fileExists', path),

  getHomePath: () => ipcRenderer.invoke('app:getHomePath'),

  // Process management
  startProcess: (projectId: string, command: string, cwd: string) =>
    ipcRenderer.invoke('process:start', projectId, command, cwd),
  stopProcess: (id: string) => ipcRenderer.invoke('process:stop', id),
  getRunningProcesses: () => ipcRenderer.invoke('process:getRunning'),
  getProcessesByProject: (projectId: string) => ipcRenderer.invoke('process:getByProject', projectId),
  isProjectRunning: (projectId: string) => ipcRenderer.invoke('process:isProjectRunning', projectId),
  getProcessById: (id: string) => ipcRenderer.invoke('process:getById', id),

  // Process event listeners
  onProcessOutput: (callback: (output: { id: string; type: string; data: string }) => void) => {
    ipcRenderer.on('process:output', (_event: unknown, output: { id: string; type: string; data: string }) => callback(output))
    return () => ipcRenderer.removeAllListeners('process:output')
  },
  onProcessExit: (callback: (data: { id: string; code: number | null; signal: string | null }) => void) => {
    ipcRenderer.on('process:exit', (_event: unknown, data: { id: string; code: number | null; signal: string | null }) => callback(data))
    return () => ipcRenderer.removeAllListeners('process:exit')
  },
  onProcessError: (callback: (data: { id: string; error: string }) => void) => {
    ipcRenderer.on('process:error', (_event: unknown, data: { id: string; error: string }) => callback(data))
    return () => ipcRenderer.removeAllListeners('process:error')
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
  getActiveGenerations: () => ipcRenderer.invoke('generation:getActive'),

  // Generation event listener
  onGenerationEvent: (callback: (event: {
    type: string
    threadId: string
    taskId?: string
    message?: string
    data?: Record<string, unknown>
  }) => void) => {
    ipcRenderer.on('generation:event', (_e: unknown, event: {
      type: string
      threadId: string
      taskId?: string
      message?: string
      data?: Record<string, unknown>
    }) => callback(event))
    return () => ipcRenderer.removeAllListeners('generation:event')
  },

  // Chat
  getChatHistory: (projectId: string) => ipcRenderer.invoke('chat:getHistory', projectId),
  sendChatMessage: (projectId: string, projectPath: string, message: string) =>
    ipcRenderer.invoke('chat:sendMessage', projectId, projectPath, message),
  clearChatHistory: (projectId: string) => ipcRenderer.invoke('chat:clearHistory', projectId)
})
