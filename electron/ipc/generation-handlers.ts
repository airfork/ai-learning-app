import { ipcMain, BrowserWindow } from 'electron'
import * as threadsRepo from '../database/repositories/generation-threads'
import * as tasksRepo from '../database/repositories/generation-tasks'
import * as messagesRepo from '../database/repositories/generation-messages'
import { generationService, GenerationEvent } from '../services/generation-service'

export function registerGenerationHandlers() {
  // Initialize generation service
  generationService.initialize()

  // Forward generation events to renderer
  generationService.on('event', (event: GenerationEvent) => {
    BrowserWindow.getAllWindows().forEach(win => {
      win.webContents.send('generation:event', event)
    })
  })
  // Thread handlers
  ipcMain.handle('generation:threads:getAll', async () => {
    return threadsRepo.getAllThreads()
  })

  ipcMain.handle('generation:threads:getById', async (_, id: string) => {
    return threadsRepo.getThreadById(id)
  })

  ipcMain.handle('generation:threads:getActive', async () => {
    return threadsRepo.getActiveThreads()
  })

  ipcMain.handle('generation:threads:getByStatus', async (_, status: threadsRepo.GenerationThread['status']) => {
    return threadsRepo.getThreadsByStatus(status)
  })

  ipcMain.handle('generation:threads:create', async (_, userPrompt: string, projectId?: string) => {
    // Create the thread
    const thread = threadsRepo.createThread(userPrompt, projectId)

    // Auto-start generation (fire and forget - don't await)
    generationService.startGeneration(thread.id).catch(error => {
      console.error('Failed to auto-start generation:', error)
    })

    return thread
  })

  ipcMain.handle('generation:threads:updateStatus', async (_, id: string, status: threadsRepo.GenerationThread['status']) => {
    return threadsRepo.updateThreadStatus(id, status)
  })

  ipcMain.handle('generation:threads:delete', async (_, id: string) => {
    // Cancel any active generation first
    try {
      await generationService.cancelGeneration(id)
    } catch (error) {
      console.error('Error cancelling generation during thread delete:', error)
    }

    // Delete associated tasks and messages
    tasksRepo.deleteTasksByThreadId(id)
    messagesRepo.deleteMessagesByThreadId(id)
    threadsRepo.deleteThread(id)
  })

  // Task handlers
  ipcMain.handle('generation:tasks:getByThread', async (_, threadId: string) => {
    return tasksRepo.getTasksByThreadId(threadId)
  })

  ipcMain.handle('generation:tasks:getById', async (_, id: string) => {
    return tasksRepo.getTaskById(id)
  })

  ipcMain.handle('generation:tasks:getNext', async (_, threadId: string) => {
    return tasksRepo.getNextExecutableTask(threadId)
  })

  ipcMain.handle('generation:tasks:getRunning', async () => {
    return tasksRepo.getRunningTasks()
  })

  ipcMain.handle('generation:tasks:create', async (_, data: {
    threadId: string
    taskType: string
    taskData: Record<string, unknown>
    dependencies?: string[]
  }) => {
    return tasksRepo.createTask(data)
  })

  ipcMain.handle('generation:tasks:updateStatus', async (_, id: string, status: tasksRepo.GenerationTask['status']) => {
    return tasksRepo.updateTaskStatus(id, status)
  })

  ipcMain.handle('generation:tasks:complete', async (_, id: string, result: Record<string, unknown>) => {
    return tasksRepo.updateTaskResult(id, result)
  })

  ipcMain.handle('generation:tasks:fail', async (_, id: string, error: string) => {
    return tasksRepo.updateTaskError(id, error)
  })

  ipcMain.handle('generation:tasks:retry', async (_, id: string) => {
    return tasksRepo.resetTaskForRetry(id)
  })

  ipcMain.handle('generation:tasks:areAllComplete', async (_, threadId: string) => {
    return tasksRepo.areAllTasksComplete(threadId)
  })

  // Generation control handlers
  ipcMain.handle('generation:start', async (_, threadId: string) => {
    try {
      await generationService.startGeneration(threadId)
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  })

  ipcMain.handle('generation:cancel', async (_, threadId: string) => {
    generationService.cancelGeneration(threadId)
    return { success: true }
  })

  ipcMain.handle('generation:fixErrors', async (_, projectId: string, errorOutput: string) => {
    try {
      await generationService.fixProjectErrors(projectId, errorOutput)
      return { success: true }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  })

  ipcMain.handle('generation:getActive', async () => {
    return generationService.getActiveGenerations()
  })

  // Message handlers
  ipcMain.handle('generation:messages:getByThread', async (_, threadId: string) => {
    return messagesRepo.getMessagesByThreadId(threadId)
  })

  ipcMain.handle('generation:messages:send', async (_, threadId: string, content: string) => {
    // Create the user message
    const message = messagesRepo.createMessage({
      threadId,
      role: 'user',
      content
    })

    // Trigger re-planning
    const thread = threadsRepo.getThreadById(threadId)
    if (thread && ['planning', 'generating', 'reviewing'].includes(thread.status)) {
      // Add system message about re-planning
      messagesRepo.createMessage({
        threadId,
        role: 'system',
        content: 'Re-planning with your feedback...'
      })

      // Trigger re-planning in generation service
      generationService.handleUserGuidance(threadId)
    }

    return { message, replanning: thread !== null && ['planning', 'generating', 'reviewing'].includes(thread?.status ?? '') }
  })
}
