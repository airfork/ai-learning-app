import { ipcMain } from 'electron'
import { chatService } from '../services/chat-service'

export function registerChatHandlers() {
  // Initialize chat service
  chatService.initialize()

  ipcMain.handle('chat:getHistory', async (_, projectId: string) => {
    return chatService.getHistory(projectId)
  })

  ipcMain.handle('chat:sendMessage', async (_, projectId: string, projectPath: string, message: string) => {
    return chatService.sendMessage(projectId, projectPath, message)
  })

  ipcMain.handle('chat:clearHistory', async (_, projectId: string) => {
    chatService.clearHistory(projectId)
    return { success: true }
  })
}
