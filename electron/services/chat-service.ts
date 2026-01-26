import { spawn } from 'child_process'
import { EventEmitter } from 'events'
import path from 'path'
import os from 'os'
import fs from 'fs'
import { v4 as uuid } from 'uuid'
import { app } from 'electron'

function isPathAllowed(targetPath: string): boolean {
  const normalizedPath = path.resolve(targetPath)
  const homeDir = os.homedir()
  return normalizedPath.startsWith(homeDir + path.sep)
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

export interface ChatHistory {
  projectId: string
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}

class ChatService extends EventEmitter {
  private chatDir: string

  constructor() {
    super()
    this.chatDir = ''
  }

  initialize() {
    this.chatDir = path.join(app.getPath('userData'), 'chat-history')
    if (!fs.existsSync(this.chatDir)) {
      fs.mkdirSync(this.chatDir, { recursive: true })
    }
  }

  private getChatFilePath(projectId: string): string {
    return path.join(this.chatDir, `${projectId}.json`)
  }

  getHistory(projectId: string): ChatHistory {
    const filePath = this.getChatFilePath(projectId)

    if (fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(filePath, 'utf-8')
        return JSON.parse(content)
      } catch {
        // Invalid file, return empty history
      }
    }

    return {
      projectId,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  }

  saveHistory(history: ChatHistory): void {
    const filePath = this.getChatFilePath(history.projectId)
    history.updatedAt = new Date().toISOString()
    fs.writeFileSync(filePath, JSON.stringify(history, null, 2))
  }

  addMessage(projectId: string, role: 'user' | 'assistant', content: string): ChatMessage {
    const history = this.getHistory(projectId)
    const message: ChatMessage = {
      id: uuid(),
      role,
      content,
      timestamp: new Date().toISOString()
    }

    history.messages.push(message)
    this.saveHistory(history)

    return message
  }

  clearHistory(projectId: string): void {
    const filePath = this.getChatFilePath(projectId)
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  }

  async sendMessage(
    projectId: string,
    projectPath: string,
    userMessage: string
  ): Promise<ChatMessage> {
    // Validate project path
    if (!isPathAllowed(projectPath)) {
      throw new Error('Invalid project path')
    }

    // Add user message to history
    this.addMessage(projectId, 'user', userMessage)

    // Get recent conversation context
    const history = this.getHistory(projectId)
    const recentMessages = history.messages.slice(-10) // Last 10 messages for context

    // Build conversation context
    const conversationContext = recentMessages
      .slice(0, -1) // Exclude the message we just added
      .map(m => `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`)
      .join('\n\n')

    // Build prompt with project context
    const prompt = `You are a helpful coding tutor. The user is learning from a project located at: ${projectPath}

You have access to all the files in this project. Help the user understand the code, explain concepts, and answer their questions.

${conversationContext ? `Previous conversation:\n${conversationContext}\n\n` : ''}Human: ${userMessage}

Provide a helpful, educational response. When referencing code, use markdown code blocks with the appropriate language. Be concise but thorough.`

    try {
      const response = await this.spawnClaude(prompt, projectPath)
      const assistantMessage = this.addMessage(projectId, 'assistant', response)
      return assistantMessage
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to get response'
      const assistantMessage = this.addMessage(
        projectId,
        'assistant',
        `Sorry, I encountered an error: ${errorMessage}`
      )
      return assistantMessage
    }
  }

  private spawnClaude(prompt: string, cwd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      let output = ''
      let errorOutput = ''

      // Use stdin instead of -p flag to avoid E2BIG on large prompts
      const proc = spawn('claude', ['--output-format', 'text'], {
        cwd,
        shell: false,
        env: { ...process.env }
      })

      // Write prompt to stdin
      proc.stdin?.write(prompt)
      proc.stdin?.end()

      proc.stdout?.on('data', (data: Buffer) => {
        output += data.toString()
      })

      proc.stderr?.on('data', (data: Buffer) => {
        errorOutput += data.toString()
      })

      proc.on('close', (code) => {
        if (code === 0) {
          resolve(output.trim())
        } else {
          reject(new Error(errorOutput || `Claude exited with code ${code}`))
        }
      })

      proc.on('error', (err) => {
        reject(err)
      })
    })
  }
}

export const chatService = new ChatService()
