import { ipcMain, BrowserWindow } from 'electron'
import { processManager, ProcessOutput } from '../services/process-manager'
import * as processRepo from '../database/repositories/processes'

// Map from manager process ID to database record ID
const managerToDbIdMap = new Map<string, string>()

export function registerProcessHandlers() {
  // Start a process for a project
  ipcMain.handle('process:start', async (_event, projectId: string, command: string, cwd: string) => {
    // Don't split the command - pass it whole and let the shell handle parsing
    // This preserves quoted arguments and complex commands like "npm run dev -- --port 3000"
    const info = processManager.spawn(projectId, command, cwd)

    // Persist to database
    const record = processRepo.createProcess({
      projectId,
      pid: info.pid,
      command,
      cwd
    })

    // Store mapping between manager ID and database ID
    managerToDbIdMap.set(info.id, record.id)

    return {
      id: record.id,
      managerId: info.id,
      pid: info.pid,
      status: info.status
    }
  })

  // Stop a running process
  ipcMain.handle('process:stop', async (_, id: string) => {
    // Find the process by database ID
    const record = processRepo.getProcessById(id)
    if (!record) {
      return { success: false, error: 'Process not found' }
    }

    // Find in process manager by PID
    const runningProcesses = processManager.getRunningProcesses()
    const proc = runningProcesses.find(p => p.pid === record.pid)

    if (proc) {
      processManager.kill(proc.id)
      managerToDbIdMap.delete(proc.id)
    }

    // Update database
    processRepo.updateProcessStatus(id, 'stopped')

    return { success: true }
  })

  // Get all running processes
  ipcMain.handle('process:getRunning', async () => {
    return processRepo.getRunningProcesses()
  })

  // Get processes for a specific project
  ipcMain.handle('process:getByProject', async (_, projectId: string) => {
    return processRepo.getProcessesByProjectId(projectId)
  })

  // Check if a project has a running process
  ipcMain.handle('process:isProjectRunning', async (_, projectId: string) => {
    const processes = processRepo.getProcessesByProjectId(projectId)
    return processes.some(p => p.status === 'running')
  })

  // Get a specific process by ID
  ipcMain.handle('process:getById', async (_, id: string) => {
    return processRepo.getProcessById(id)
  })

  // Set up output streaming - translate manager ID to database ID
  processManager.on('output', (output: ProcessOutput) => {
    const dbId = managerToDbIdMap.get(output.id)
    if (!dbId) return

    // Send to all renderer windows with database ID
    BrowserWindow.getAllWindows().forEach(win => {
      win.webContents.send('process:output', {
        id: dbId,
        type: output.type,
        data: output.data
      })
    })
  })

  processManager.on('exit', ({ id, code, signal }: { id: string; code: number | null; signal: string | null }) => {
    const dbId = managerToDbIdMap.get(id)

    // Update database status based on code
    if (dbId) {
      processRepo.updateProcessStatus(dbId, code === 0 ? 'stopped' : 'crashed')
      managerToDbIdMap.delete(id)
    }

    // Notify renderers with database ID
    BrowserWindow.getAllWindows().forEach(win => {
      win.webContents.send('process:exit', { id: dbId || id, code, signal })
    })
  })

  processManager.on('error', ({ id, error }: { id: string; error: string }) => {
    const dbId = managerToDbIdMap.get(id)

    BrowserWindow.getAllWindows().forEach(win => {
      win.webContents.send('process:error', { id: dbId || id, error })
    })
  })
}

// Call on app startup to clean up stale processes
export function cleanupStaleProcesses() {
  // Get all processes marked as 'running' in the database
  const runningRecords = processRepo.getRunningProcesses()

  let markedCrashed = 0
  let stillRunning = 0

  for (const record of runningRecords) {
    if (record.pid) {
      // Check if the PID is still alive
      const isAlive = processManager.checkPidAlive(record.pid)

      if (isAlive) {
        // Process is still running but we can't re-attach to it
        // Mark it as crashed since we lost the connection
        // (We can't capture stdout/stderr from an already-running process)
        console.log(`Process ${record.pid} (${record.command}) is still running but unreachable`)
        processRepo.updateProcessStatus(record.id, 'crashed')
        stillRunning++
      } else {
        // Process is dead, mark as crashed
        processRepo.updateProcessStatus(record.id, 'crashed')
        markedCrashed++
      }
    } else {
      // No PID recorded, mark as crashed
      processRepo.updateProcessStatus(record.id, 'crashed')
      markedCrashed++
    }
  }

  if (markedCrashed > 0 || stillRunning > 0) {
    console.log(`Startup cleanup: ${markedCrashed} dead processes, ${stillRunning} orphaned processes`)
  }

  // Also cleanup old process records
  const cleanedCount = processRepo.cleanupOldProcesses(7)
  if (cleanedCount > 0) {
    console.log(`Cleaned up ${cleanedCount} old process records`)
  }
}
