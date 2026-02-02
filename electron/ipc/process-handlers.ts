import { ipcMain, BrowserWindow, app } from 'electron'
import { processManager, ProcessOutput } from '../services/process-manager'
import * as processRepo from '../database/repositories/processes'
import * as projectsRepo from '../database/repositories/projects'
import fs from 'fs'
import path from 'path'

// Map from manager process ID to database record ID
const managerToDbIdMap = new Map<string, string>()

const logStreams = new Map<string, fs.WriteStream>()
const LOG_DIR = path.join(app.getPath('userData'), 'logs')

function ensureLogDir(projectId: string): string {
  const dir = path.join(LOG_DIR, projectId)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function registerProcessHandlers() {
  // Start a process for a project
  ipcMain.handle('process:start', async (_event, projectId: string, command: string, cwd: string) => {
    // If this looks like an npm/pnpm/yarn command and node_modules doesn't exist, install first
    let actualCommand = command
    const needsNodeModules = /^(npm|pnpm|yarn)\s/.test(command)
    if (needsNodeModules && !fs.existsSync(path.join(cwd, 'node_modules'))) {
      const pm = command.split(/\s/)[0] // npm, pnpm, or yarn
      actualCommand = `${pm} install && ${command}`
    }

    // Look up assigned port for this project
    const projectPort = projectsRepo.getAssignedPort(projectId)

    // Inject port into command if applicable
    let portEnv: Record<string, string> = {}
    if (projectPort) {
      if (/\b(vite|next)\b/.test(actualCommand)) {
        actualCommand = `${actualCommand} --port ${projectPort}`
      } else {
        portEnv = { PORT: String(projectPort) }
      }
    }

    const info = processManager.spawn(projectId, actualCommand, cwd, portEnv)

    // Persist to database
    const record = processRepo.createProcess({
      projectId,
      pid: info.pid,
      command,
      cwd,
      port: projectPort ?? undefined
    })

    // Store mapping between manager ID and database ID
    managerToDbIdMap.set(info.id, record.id)

    // Open log file for streaming output
    const logDir = ensureLogDir(projectId)
    const logFilePath = path.join(logDir, `${record.id}.log`)
    const logStream = fs.createWriteStream(logFilePath, { flags: 'a' })
    logStreams.set(record.id, logStream)
    processRepo.updateProcessLogFile(record.id, logFilePath)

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

  // Get run log content from disk
  ipcMain.handle('process:getRunLog', async (_, runId: string) => {
    const record = processRepo.getProcessById(runId)
    if (!record) return null
    const logFilePath = record.logFile ?? path.join(ensureLogDir(record.projectId), `${record.id}.log`)
    if (!record.logFile) {
      processRepo.updateProcessLogFile(record.id, logFilePath)
    }
    try {
      if (!fs.existsSync(logFilePath)) return null
      return fs.readFileSync(logFilePath, 'utf-8')
    } catch {
      return null
    }
  })

  // Get all runs for a project (not just running)
  ipcMain.handle('process:getAllByProject', async (_, projectId: string) => {
    return processRepo.getRunsByProjectId(projectId)
  })

  // Get all projects that have run commands, with their latest run info
  ipcMain.handle('process:getProjectsWithRuns', async () => {
    const projects = projectsRepo.getAllProjects()
    const result = projects
      .filter((p: any) => p.runCommand)
      .map((p: any) => {
        const runs = processRepo.getRunsByProjectId(p.id, 1)
        const latestRun = runs[0] || null
        const activeRun = latestRun?.status === 'running' ? latestRun : null
        return { project: p, latestRun, activeRun }
      })
    result.sort((a: any, b: any) => {
      if (a.activeRun && !b.activeRun) return -1
      if (!a.activeRun && b.activeRun) return 1
      const aTime = a.latestRun?.startedAt || a.project.createdAt
      const bTime = b.latestRun?.startedAt || b.project.createdAt
      return bTime.localeCompare(aTime)
    })
    return result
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

    // Write to log file
    const logStream = logStreams.get(dbId)
    if (logStream) {
      logStream.write(output.data)
    }
  })

  processManager.on('exit', ({ id, code, signal }: { id: string; code: number | null; signal: string | null }) => {
    const dbId = managerToDbIdMap.get(id)

    if (dbId) {
      // Update with stopped_at and exit_code
      processRepo.updateProcessStopped(dbId, code === 0 || code === null ? 'stopped' : 'crashed', code)
      managerToDbIdMap.delete(id)

      // Close log stream
      const logStream = logStreams.get(dbId)
      if (logStream) {
        logStream.end()
        logStreams.delete(dbId)
      }

      // Clean up excess runs for this project
      const record = processRepo.getProcessById(dbId)
      if (record) {
        processRepo.cleanupExcessRuns(record.projectId, 3)
      }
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
  const runningRecords = processRepo.getRunningProcesses()

  let reattached = 0
  let markedCrashed = 0

  for (const record of runningRecords) {
    if (record.pid) {
      const isAlive = processManager.checkPidAlive(record.pid)

      if (isAlive) {
        const info = processManager.reattach(
          record.id,
          record.projectId,
          record.pid,
          record.command,
          record.cwd
        )

        if (info) {
          managerToDbIdMap.set(record.id, record.id)

          // Reopen log stream for reattached process
          if (record.logFile) {
            const logStream = fs.createWriteStream(record.logFile, { flags: 'a' })
            logStreams.set(record.id, logStream)
          }

          console.log(`Reattached to process ${record.pid} (${record.command})`)
          reattached++
        } else {
          processRepo.updateProcessStatus(record.id, 'crashed')
          markedCrashed++
        }
      } else {
        processRepo.updateProcessStatus(record.id, 'crashed')
        markedCrashed++
      }
    } else {
      processRepo.updateProcessStatus(record.id, 'crashed')
      markedCrashed++
    }
  }

  if (reattached > 0 || markedCrashed > 0) {
    console.log(`Startup: ${reattached} processes reattached, ${markedCrashed} marked crashed`)
  }

  // Clean up old run log files (30 days)
  const oldRuns = processRepo.getAllProcesses().filter(r =>
    r.status !== 'running' &&
    r.createdAt < new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  )
  for (const run of oldRuns) {
    if (run.logFile) {
      try { fs.unlinkSync(run.logFile) } catch { /* ignore */ }
    }
  }
  const cleanedCount = processRepo.cleanupOldRuns(30)
  if (cleanedCount > 0) {
    console.log(`Cleaned up ${cleanedCount} old process records`)
  }
}
