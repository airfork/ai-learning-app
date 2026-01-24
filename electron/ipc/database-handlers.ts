import { ipcMain } from 'electron'
import * as projectsRepo from '../database/repositories/projects.js'
import * as settingsRepo from '../database/repositories/settings.js'

export function registerDatabaseHandlers() {
  ipcMain.handle('db:projects:getAll', () => projectsRepo.getAllProjects())
  ipcMain.handle('db:projects:getById', (_, id: string) => projectsRepo.getProjectById(id))
  ipcMain.handle('db:projects:create', (_, data) => projectsRepo.createProject(data))
  ipcMain.handle('db:projects:update', (_, id: string, data) => projectsRepo.updateProject(id, data))
  ipcMain.handle('db:projects:delete', (_, id: string) => projectsRepo.deleteProject(id))

  ipcMain.handle('db:settings:getAll', () => settingsRepo.getAllSettings())
  ipcMain.handle('db:settings:update', (_, updates) => {
    settingsRepo.updateSettings(updates)
    return settingsRepo.getAllSettings()
  })
}
