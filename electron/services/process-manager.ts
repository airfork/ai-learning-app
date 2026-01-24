import { spawn, ChildProcess } from 'child_process'
import { EventEmitter } from 'events'
import { v4 as uuid } from 'uuid'

export interface ProcessInfo {
  id: string
  projectId: string
  pid: number
  command: string
  args: string[]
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

  spawn(projectId: string, command: string, args: string[], cwd: string): ProcessInfo {
    const id = uuid()
    const startedAt = new Date().toISOString()

    const proc = spawn(command, args, {
      cwd,
      shell: true,
      env: { ...process.env, FORCE_COLOR: '1' }
    })

    const info: ProcessInfo = {
      id,
      projectId,
      pid: proc.pid!,
      command,
      args,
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

  kill(id: string): boolean {
    const proc = this.processes.get(id)
    if (!proc) return false

    const info = this.processInfo.get(id)
    if (info) {
      info.status = 'stopped'
    }

    proc.kill('SIGTERM')
    this.processes.delete(id)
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
