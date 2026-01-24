import { contextBridge, ipcRenderer } from 'electron'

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
  fileExists: (path: string) => ipcRenderer.invoke('fs:fileExists', path)
})
