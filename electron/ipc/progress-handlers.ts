import { ipcMain } from 'electron'
import * as progressRepo from '../database/repositories/learning-progress'

export function registerProgressHandlers() {
  ipcMain.handle('progress:getByProject', async (_, projectId: string) => {
    return progressRepo.getProgressByProjectId(projectId)
  })

  ipcMain.handle('progress:getAll', async () => {
    return progressRepo.getAllProgress()
  })

  ipcMain.handle('progress:getRecentlyViewed', async (_, limit?: number) => {
    return progressRepo.getRecentlyViewed(limit)
  })

  ipcMain.handle('progress:recordView', async (_, projectId: string) => {
    return progressRepo.recordView(projectId)
  })

  ipcMain.handle('progress:addTime', async (_, projectId: string, seconds: number) => {
    return progressRepo.addTimeSpent(projectId, seconds)
  })

  ipcMain.handle('progress:markLessonComplete', async (_, projectId: string, completed: boolean) => {
    return progressRepo.markLessonCompleted(projectId, completed)
  })

  ipcMain.handle('progress:addConcept', async (_, projectId: string, concept: string) => {
    return progressRepo.addConceptExposed(projectId, concept)
  })

  ipcMain.handle('progress:updateNotes', async (_, projectId: string, notes: string) => {
    return progressRepo.updateNotes(projectId, notes)
  })

  ipcMain.handle('progress:getStats', async () => {
    return {
      totalTimeSpent: progressRepo.getTotalTimeSpent(),
      totalConcepts: progressRepo.getTotalConceptsLearned(),
      completedLessons: progressRepo.getCompletedLessonsCount()
    }
  })
}
