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
  createdAt: string
  updatedAt: string
}

export interface ProcessStartResult {
  id: string
  managerId: string
  pid: number
  status: string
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

      // Process management
      startProcess: (projectId: string, command: string, cwd: string) => Promise<ProcessStartResult>
      stopProcess: (id: string) => Promise<{ success: boolean; error?: string }>
      getRunningProcesses: () => Promise<ProcessRecord[]>
      getProcessesByProject: (projectId: string) => Promise<ProcessRecord[]>
      isProjectRunning: (projectId: string) => Promise<boolean>
      getProcessById: (id: string) => Promise<ProcessRecord | null>

      // Process event listeners
      onProcessOutput: (callback: (output: { id: string; type: string; data: string }) => void) => () => void
      onProcessExit: (callback: (data: { id: string; code: number | null; signal: string | null }) => void) => () => void
      onProcessError: (callback: (data: { id: string; error: string }) => void) => () => void
    }
  }
}

export {}
