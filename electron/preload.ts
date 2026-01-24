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
  }
})
