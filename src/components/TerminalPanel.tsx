import { useState, useEffect, useRef, useCallback } from 'react'
import { Terminal, Loader2, Wrench } from 'lucide-react'
import TerminalView from './TerminalView'
import type { ProcessRecord } from '@/types/electron'

interface TerminalPanelProps {
  projectId: string
  runningProcess: ProcessRecord | null
}

const MIN_HEIGHT = 100
const MAX_HEIGHT_RATIO = 0.8
const DEFAULT_HEIGHT_RATIO = 0.4

export default function TerminalPanel({ projectId, runningProcess }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [lastLog, setLastLog] = useState<string | null>(null)
  const [lastRunId, setLastRunId] = useState<string | null>(null)
  const [fixLoading, setFixLoading] = useState(false)
  const [lastRunStatus, setLastRunStatus] = useState<string | null>(null)
  const [runningLog, setRunningLog] = useState<string | null>(null)

  const storageKey = `terminal-panel-${projectId}`
  const getPersistedState = useCallback(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored) return JSON.parse(stored) as { open: boolean; height: number }
    } catch { /* ignore */ }
    return { open: false, height: 0 }
  }, [storageKey])

  const [isOpen, setIsOpen] = useState(() => getPersistedState().open)
  const [panelHeight, setPanelHeight] = useState(() => getPersistedState().height)
  const isDragging = useRef(false)

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify({ open: isOpen, height: panelHeight }))
  }, [isOpen, panelHeight, storageKey])

  const prevRunningRef = useRef(runningProcess)
  useEffect(() => {
    if (runningProcess && !prevRunningRef.current) {
      setIsOpen(true)
    }
    prevRunningRef.current = runningProcess
  }, [runningProcess])

  useEffect(() => {
    if (runningProcess) {
      setLastRunStatus(null)
      return
    }
    async function loadLastLog() {
      const runs = await window.electronAPI.getAllProcessesByProject(projectId)
      const lastRun = runs.find(r => r.status !== 'running')
      if (lastRun) {
        setLastRunId(lastRun.id)
        const log = await window.electronAPI.getRunLog(lastRun.id)
        setLastLog(log)
        setLastRunStatus(lastRun.status)
      } else {
        setLastRunId(null)
        setLastLog(null)
        setLastRunStatus(null)
      }
    }
    loadLastLog()
  }, [projectId, runningProcess])

  useEffect(() => {
    if (!runningProcess) {
      setRunningLog(null)
      return
    }

    let cancelled = false
    async function loadRunningLog() {
      try {
        const log = await window.electronAPI.getRunLog(runningProcess.id)
        if (!cancelled) {
          setRunningLog(log)
        }
      } catch {
        if (!cancelled) {
          setRunningLog(null)
        }
      }
    }

    loadRunningLog()

    return () => {
      cancelled = true
    }
  }, [runningProcess?.id])

  function getEffectiveHeight(): number {
    if (panelHeight > 0) return panelHeight
    const parent = containerRef.current?.parentElement
    if (parent) return parent.clientHeight * DEFAULT_HEIGHT_RATIO
    return 300
  }

  function handleMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    isDragging.current = true
    const startY = e.clientY
    const startHeight = getEffectiveHeight()

    function onMouseMove(e: MouseEvent) {
      if (!isDragging.current) return
      const parent = containerRef.current?.parentElement
      const maxHeight = parent ? parent.clientHeight * MAX_HEIGHT_RATIO : 600
      const newHeight = Math.max(MIN_HEIGHT, Math.min(maxHeight, startHeight + (startY - e.clientY)))
      setPanelHeight(newHeight)
    }

    function onMouseUp() {
      isDragging.current = false
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }

  function togglePanel() {
    setIsOpen(prev => !prev)
  }

  async function handleFix() {
    if (!lastLog) return
    setFixLoading(true)
    try {
      await window.electronAPI.fixProjectErrors(projectId, lastLog)
    } catch (error) {
      console.error('Fix failed:', error)
    } finally {
      setFixLoading(false)
    }
  }

  const hasContent = runningProcess || lastLog
  if (!hasContent) {
    return null
  }

  const statusColor = runningProcess
    ? 'bg-green-500'
    : lastRunId
    ? 'bg-muted-foreground'
    : ''

  return (
    <div ref={containerRef} className="flex flex-col shrink-0">
      <div className="flex items-center">
        <button
          onClick={togglePanel}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium border-t border-border hover:bg-muted/50 transition-colors flex-1"
        >
          <Terminal className="size-3" />
          <span>Terminal</span>
          {statusColor && (
            <span className={`size-2 rounded-full ${statusColor}`} />
          )}
        </button>
        {lastRunStatus === 'crashed' && !runningProcess && (
          <button
            onClick={handleFix}
            disabled={fixLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border-t border-l border-border hover:bg-muted/50 transition-colors text-orange-500"
          >
            {fixLoading ? <Loader2 className="size-3 animate-spin" /> : <Wrench className="size-3" />}
            {fixLoading ? 'Fixing...' : 'Fix this'}
          </button>
        )}
      </div>

      <div
        onMouseDown={isOpen ? handleMouseDown : undefined}
        className={`bg-border transition-colors ${
          isOpen
            ? 'h-1 cursor-row-resize hover:bg-primary/50'
            : 'h-0 pointer-events-none opacity-0'
        }`}
      />
      <div
        style={{ height: isOpen ? getEffectiveHeight() : 0 }}
        className="overflow-hidden transition-[height] duration-200"
      >
        <div className={`h-full ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          {runningProcess ? (
            <TerminalView processId={runningProcess.id} initialContent={runningLog ?? undefined} />
          ) : lastLog ? (
            <TerminalView key={lastRunId} initialContent={lastLog} />
          ) : null}
        </div>
      </div>
    </div>
  )
}
