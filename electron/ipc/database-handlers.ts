import { ipcMain, app } from 'electron'
import * as projectsRepo from '../database/repositories/projects'
import * as settingsRepo from '../database/repositories/settings'
import { generationService } from '../services/generation-service'
import * as threadsRepo from '../database/repositories/generation-threads'
import fs from 'fs'
import path from 'path'
import os from 'os'

function isPathSafeToDelete(projectPath: string): boolean {
  // Normalize the path
  const normalizedPath = path.resolve(projectPath)

  // Get user's home directory
  const homeDir = os.homedir()

  // List of dangerous paths that should NEVER be deleted
  const dangerousPaths = [
    '/',
    homeDir,
    path.join(homeDir, 'Documents'),
    path.join(homeDir, 'Desktop'),
    path.join(homeDir, 'Downloads'),
    '/usr',
    '/etc',
    '/var',
    '/bin',
    '/sbin',
    '/System',
    '/Applications',
    '/Library',
  ]

  // Check if path is exactly a dangerous path
  if (dangerousPaths.includes(normalizedPath)) {
    return false
  }

  // Path must be under home directory (basic sandboxing)
  if (!normalizedPath.startsWith(homeDir + path.sep)) {
    return false
  }

  // Path must be at least 2 levels deep from home to prevent accidents
  // e.g., /Users/name/projects/my-project is OK
  // e.g., /Users/name/projects is NOT OK
  const relativePath = path.relative(homeDir, normalizedPath)
  const depth = relativePath.split(path.sep).filter(Boolean).length
  if (depth < 2) {
    return false
  }

  return true
}

export function registerDatabaseHandlers() {
  ipcMain.handle('db:projects:getAll', () => projectsRepo.getAllProjects())
  ipcMain.handle('db:projects:getById', (_, id: string) => projectsRepo.getProjectById(id))
  ipcMain.handle('db:projects:create', (_, data) => projectsRepo.createProject(data))
  ipcMain.handle('db:projects:update', (_, id: string, data) => projectsRepo.updateProject(id, data))
  ipcMain.handle('db:projects:delete', (_, id: string) => {
    projectsRepo.deleteProject(id)
    // Clean up log files for this project
    const logDir = path.join(app.getPath('userData'), 'logs', id)
    try { fs.rmSync(logDir, { recursive: true, force: true }) } catch { /* ignore */ }
  })

  // Delete project with optional filesystem deletion
  ipcMain.handle('db:projects:deleteWithFiles', async (_, id: string, deleteFiles: boolean) => {
    const project = projectsRepo.getProjectById(id)
    if (!project) return { success: false, error: 'Project not found' }

    // Cancel any active generations for this project's threads
    const threads = threadsRepo.getThreadsByProjectId(id)
    for (const thread of threads) {
      try {
        await generationService.cancelGeneration(thread.id)
      } catch (error) {
        console.error('Error cancelling generation for thread:', thread.id, error)
      }
    }

    // Delete from database first (cascade deletes process_runs rows)
    projectsRepo.deleteProject(id)

    // Clean up log files for this project
    const logDir = path.join(app.getPath('userData'), 'logs', id)
    try { fs.rmSync(logDir, { recursive: true, force: true }) } catch { /* ignore */ }

    // Optionally delete filesystem
    if (deleteFiles && project.path) {
      // Validate path before deletion
      if (!isPathSafeToDelete(project.path)) {
        console.error(`[deleteWithFiles] Refusing to delete unsafe path: ${project.path}`)
        return {
          success: true,
          filesDeleted: false,
          error: 'Path failed safety validation'
        }
      }

      try {
        // Use async fs.rm instead of sync rmSync
        await fs.promises.rm(project.path, { recursive: true, force: true })
        return { success: true, filesDeleted: true }
      } catch (error) {
        // DB deleted but files couldn't be removed
        return {
          success: true,
          filesDeleted: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }
    }

    return { success: true, filesDeleted: false }
  })

  ipcMain.handle('db:settings:getAll', () => settingsRepo.getAllSettings())
  ipcMain.handle('db:settings:update', (_, updates) => {
    settingsRepo.updateSettings(updates)
    return settingsRepo.getAllSettings()
  })
}
