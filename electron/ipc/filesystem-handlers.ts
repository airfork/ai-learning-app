import { ipcMain } from 'electron'
import * as fs from 'fs'
import * as path from 'path'

export interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

function shouldSkip(name: string): boolean {
  return name.startsWith('.') || name === 'node_modules'
}

function buildFileTree(dirPath: string, currentDepth: number = 0, maxDepth: number = 4): FileNode[] {
  if (currentDepth >= maxDepth) {
    return []
  }

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    const nodes: FileNode[] = []

    for (const entry of entries) {
      if (shouldSkip(entry.name)) {
        continue
      }

      const fullPath = path.join(dirPath, entry.name)

      if (entry.isDirectory()) {
        const children = buildFileTree(fullPath, currentDepth + 1, maxDepth)
        nodes.push({
          name: entry.name,
          path: fullPath,
          type: 'directory',
          children,
        })
      } else if (entry.isFile()) {
        nodes.push({
          name: entry.name,
          path: fullPath,
          type: 'file',
        })
      }
    }

    nodes.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'directory' ? -1 : 1
      }
      return a.name.localeCompare(b.name)
    })

    return nodes
  } catch (error) {
    console.error(`Error reading directory ${dirPath}:`, error)
    return []
  }
}

export function registerFilesystemHandlers() {
  ipcMain.handle('fs:getFileTree', (_, dirPath: string) => {
    try {
      if (!fs.existsSync(dirPath)) {
        return []
      }
      return buildFileTree(dirPath)
    } catch (error) {
      console.error('Error building file tree:', error)
      return []
    }
  })

  ipcMain.handle('fs:readFile', (_, filePath: string) => {
    try {
      if (!fs.existsSync(filePath)) {
        throw new Error('File not found')
      }
      return fs.readFileSync(filePath, 'utf-8')
    } catch (error) {
      console.error('Error reading file:', error)
      throw error
    }
  })

  ipcMain.handle('fs:fileExists', (_, filePath: string) => {
    try {
      return fs.existsSync(filePath)
    } catch (error) {
      console.error('Error checking file existence:', error)
      return false
    }
  })
}
