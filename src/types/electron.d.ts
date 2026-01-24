import type { Project, Settings } from './database'

export interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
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
    }
  }
}

export {}
