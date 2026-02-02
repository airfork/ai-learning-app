import { spawn, ChildProcess } from 'child_process'
import { EventEmitter } from 'events'
import { v4 as uuid } from 'uuid'

export interface ProcessInfo {
  id: string
  projectId: string
  pid: number
  command: string
  cwd: string
  startedAt: string
  status: 'running' | 'stopped' | 'crashed'
}

export interface ProcessOutput {
  id: string
  type: 'stdout' | 'stderr'
  data: string
}

class ProcessManager extends EventEmitter {
  private processes: Map<string, ChildProcess> = new Map()
  private processInfo: Map<string, ProcessInfo> = new Map()
  private pollIntervals: Map<string, NodeJS.Timeout> = new Map()

  spawn(projectId: string, command: string, cwd: string, extraEnv?: Record<string, string>): ProcessInfo {
    const id = uuid()
    const startedAt = new Date().toISOString()

    const proc = spawn(command, [], {
      cwd,
      shell: true,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '1', ...extraEnv }
    })

    proc.unref()

    // Check if spawn succeeded
    if (proc.pid === undefined) {
      throw new Error(`Failed to spawn process: ${command}`)
    }

    const info: ProcessInfo = {
      id,
      projectId,
      pid: proc.pid,
      command,
      cwd,
      startedAt,
      status: 'running'
    }

    this.processes.set(id, proc)
    this.processInfo.set(id, info)

    proc.stdout?.on('data', (data: Buffer) => {
      this.emit('output', { id, type: 'stdout', data: data.toString() } as ProcessOutput)
    })

    proc.stderr?.on('data', (data: Buffer) => {
      this.emit('output', { id, type: 'stderr', data: data.toString() } as ProcessOutput)
    })

    proc.on('exit', (code, signal) => {
      const currentInfo = this.processInfo.get(id)
      if (currentInfo) {
        currentInfo.status = code === 0 ? 'stopped' : 'crashed'
        this.emit('exit', { id, code, signal })
      }
      this.processes.delete(id)
    })

    proc.on('error', (err) => {
      const currentInfo = this.processInfo.get(id)
      if (currentInfo) {
        currentInfo.status = 'crashed'
        this.emit('error', { id, error: err.message })
      }
      this.processes.delete(id)
    })

    return info
  }

  reattach(id: string, projectId: string, pid: number, command: string, cwd: string): ProcessInfo | null {
    if (!this.checkPidAlive(pid)) {
      return null
    }

    const info: ProcessInfo = {
      id,
      projectId,
      pid,
      command,
      cwd,
      startedAt: new Date().toISOString(),
      status: 'running'
    }

    this.processInfo.set(id, info)

    // Start polling for process exit since we can't attach to stdout/stderr
    const pollInterval = setInterval(() => {
      if (!this.checkPidAlive(pid)) {
        clearInterval(pollInterval)
        this.pollIntervals.delete(id)
        const currentInfo = this.processInfo.get(id)
        if (currentInfo && currentInfo.status === 'running') {
          currentInfo.status = 'stopped'
          this.emit('exit', { id, code: null, signal: null })
        }
      }
    }, 2000)

    this.pollIntervals.set(id, pollInterval)

    return info
  }

  killByPid(pid: number): boolean {
    try {
      // Kill entire process group (negative PID) since processes are spawned with detached: true
      process.kill(-pid, 'SIGTERM')
      return true
    } catch {
      try {
        process.kill(pid, 'SIGTERM')
        return true
      } catch {
        return false
      }
    }
  }

  kill(id: string): boolean {
    const info = this.processInfo.get(id)
    if (!info) return false

    const proc = this.processes.get(id)
    if (proc && proc.pid) {
      // Kill the entire process group (negative PID) since we spawn with detached: true
      try {
        process.kill(-proc.pid, 'SIGTERM')
      } catch {
        // Fallback to killing just the process
        try { proc.kill('SIGTERM') } catch { /* already exited */ }
      }
      this.processes.delete(id)
    } else if (info.pid) {
      // Fallback to PID-based killing for reattached processes
      try {
        process.kill(-info.pid, 'SIGTERM')
      } catch {
        try { process.kill(info.pid, 'SIGTERM') } catch { /* already exited */ }
      }
    }

    info.status = 'stopped'

    // Clean up poll interval if exists
    const pollInterval = this.pollIntervals.get(id)
    if (pollInterval) {
      clearInterval(pollInterval)
      this.pollIntervals.delete(id)
    }

    return true
  }

  getProcess(id: string): ProcessInfo | undefined {
    return this.processInfo.get(id)
  }

  getRunningProcesses(): ProcessInfo[] {
    return Array.from(this.processInfo.values()).filter(p => p.status === 'running')
  }

  getAllProcesses(): ProcessInfo[] {
    return Array.from(this.processInfo.values())
  }

  isRunning(id: string): boolean {
    return this.processes.has(id)
  }

  checkPidAlive(pid: number): boolean {
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
}

export const processManager = new ProcessManager()
