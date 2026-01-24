import { ipcMain } from 'electron'
import { scanDirectory } from '../services/project-scanner.js'
import * as projectsRepo from '../database/repositories/projects.js'

export function registerScannerHandlers() {
  ipcMain.handle('scanner:scan', async (_, dirPath: string) => {
    const scanned = scanDirectory(dirPath)
    return scanned
  })

  ipcMain.handle('scanner:syncProjects', async (_, dirPath: string) => {
    const scanned = scanDirectory(dirPath)
    const existing = projectsRepo.getAllProjects()
    const existingPaths = new Set(existing.map(p => p.path))

    const added: string[] = []

    for (const project of scanned) {
      if (!existingPaths.has(project.path)) {
        const created = projectsRepo.createProject({
          path: project.path,
          name: project.name
        })

        if (created) {
          projectsRepo.updateProject(created.id, {
            languages: project.languages,
            frameworks: project.frameworks,
            hasTests: project.hasTests ? 1 : 0,
            packageManager: project.packageManager,
            runCommand: project.runCommand,
            status: 'complete',
            lastIndexed: new Date().toISOString()
          } as any)
          added.push(project.name)
        }
      }
    }

    return { added, total: scanned.length }
  })
}
