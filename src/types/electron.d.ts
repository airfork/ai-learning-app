import type { Project, Settings } from './database'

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
    }
  }
}

export {}
