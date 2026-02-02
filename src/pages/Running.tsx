import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Terminal, Play, Square, ArrowLeft, Clock, ChevronRight } from 'lucide-react'
import type { Project } from '@/types/database'
import type { ProcessRecord } from '@/types/electron'
import TerminalView from '@/components/TerminalView'

interface ProjectWithRuns {
  project: Project
  latestRun: ProcessRecord | null
  activeRun: ProcessRecord | null
}

function formatRelativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d ago`
}

function formatDuration(startedAt: string, stoppedAt?: string | null): string {
  const start = new Date(startedAt).getTime()
  const end = stoppedAt ? new Date(stoppedAt).getTime() : Date.now()
  const diffMs = end - start
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

export default function Running() {
  const { projectId } = useParams()
  const navigate = useNavigate()

  if (projectId) {
    return <ProjectRunsView projectId={projectId} onBack={() => navigate('/running')} />
  }

  return <ProjectListView onSelect={(id) => navigate(`/running/${id}`)} />
}

function ProjectListView({ onSelect }: { onSelect: (id: string) => void }) {
  const [projects, setProjects] = useState<ProjectWithRuns[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'running'>('all')

  const loadProjects = useCallback(async () => {
    try {
      const data = await window.electronAPI.getProjectsWithRuns()
      setProjects(data)
    } catch (error) {
      console.error('Failed to load projects:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadProjects() }, [loadProjects])

  useEffect(() => {
    const cleanup = window.electronAPI.onProcessExit(() => loadProjects())
    return cleanup
  }, [loadProjects])

  const filtered = filter === 'running'
    ? projects.filter(p => p.activeRun)
    : projects

  if (loading) {
    return <div className="p-6 text-muted-foreground">Loading...</div>
  }

  return (
    <div className="flex flex-col h-full p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Running</h2>
        <div className="flex gap-1 p-1 bg-muted/50 rounded-lg">
          {(['all', 'running'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                filter === f
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {f === 'all' ? 'All' : 'Running'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="size-5 text-primary" />
              <CardTitle>
                {filter === 'running' ? 'No Running Processes' : 'No Runnable Projects'}
              </CardTitle>
            </div>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(({ project, latestRun, activeRun }) => (
            <button
              key={project.id}
              onClick={() => onSelect(project.id)}
              className="w-full flex items-center gap-4 p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors text-left"
            >
              <Terminal className="size-5 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{project.name}</span>
                  {activeRun ? (
                    <Badge variant="default" className="shrink-0">Running</Badge>
                  ) : latestRun ? (
                    <Badge variant="secondary" className="shrink-0">{latestRun.status}</Badge>
                  ) : (
                    <Badge variant="outline" className="shrink-0">Never Run</Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                  {activeRun?.port && <span>:{activeRun.port}</span>}
                  {latestRun?.startedAt && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatRelativeTime(latestRun.startedAt)}
                    </span>
                  )}
                  <span className="font-mono truncate">{project.runCommand}</span>
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ProjectRunsView({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const [project, setProject] = useState<Project | null>(null)
  const [runs, setRuns] = useState<ProcessRecord[]>([])
  const [activeRun, setActiveRun] = useState<ProcessRecord | null>(null)
  const [activeRunLog, setActiveRunLog] = useState<string | null>(null)
  const [selectedHistoryRunId, setSelectedHistoryRunId] = useState<string | null>(null)
  const [historyLog, setHistoryLog] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    try {
      const [proj, allRuns] = await Promise.all([
        window.electronAPI.getProject(projectId),
        window.electronAPI.getAllProcessesByProject(projectId),
      ])
      setProject(proj)
      setRuns(allRuns)
      setActiveRun(allRuns.find(r => r.status === 'running') || null)
    } catch (error) {
      console.error('Failed to load project runs:', error)
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => { loadData() }, [loadData])

  useEffect(() => {
    if (!activeRun) {
      setActiveRunLog(null)
      return
    }

    let cancelled = false
    async function loadActiveRunLog() {
      try {
        const log = await window.electronAPI.getRunLog(activeRun.id)
        if (!cancelled) {
          setActiveRunLog(log)
        }
      } catch {
        if (!cancelled) {
          setActiveRunLog(null)
        }
      }
    }

    loadActiveRunLog()

    return () => {
      cancelled = true
    }
  }, [activeRun?.id])

  useEffect(() => {
    const cleanup = window.electronAPI.onProcessExit(() => loadData())
    return cleanup
  }, [loadData])

  async function handleRun() {
    if (!project?.runCommand) return
    await window.electronAPI.startProcess(project.id, project.runCommand, project.path)
    await loadData()
  }

  async function handleStop() {
    if (!activeRun) return
    await window.electronAPI.stopProcess(activeRun.id)
    await loadData()
  }

  async function viewHistoryLog(runId: string) {
    if (selectedHistoryRunId === runId) {
      setSelectedHistoryRunId(null)
      setHistoryLog(null)
      return
    }
    const log = await window.electronAPI.getRunLog(runId)
    setSelectedHistoryRunId(runId)
    setHistoryLog(log)
  }

  const pastRuns = runs.filter(r => r.status !== 'running')

  if (loading) return <div className="p-6 text-muted-foreground">Loading...</div>
  if (!project) return <div className="p-6 text-muted-foreground">Project not found</div>

  return (
    <div className="flex flex-col h-full p-6">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </Button>
        <div className="flex-1">
          <h2 className="text-2xl font-bold">{project.name}</h2>
          {project.assignedPort && (
            <span className="text-sm text-muted-foreground">Port: {project.assignedPort}</span>
          )}
        </div>
        {activeRun ? (
          <Button variant="destructive" size="sm" onClick={handleStop}>
            <Square className="size-4 mr-1" /> Stop
          </Button>
        ) : project.runCommand ? (
          <Button size="sm" onClick={handleRun}>
            <Play className="size-4 mr-1" /> Run
          </Button>
        ) : null}
      </div>

      {activeRun && (
        <Card className="flex-1 flex flex-col overflow-hidden mb-4">
          <CardHeader className="py-2 border-b">
            <div className="flex items-center gap-2 text-sm">
              <Badge variant="default">Running</Badge>
              <span className="text-muted-foreground font-mono text-xs">{activeRun.command}</span>
              <span className="text-muted-foreground text-xs">
                {activeRun.startedAt && formatDuration(activeRun.startedAt)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex-1 p-0 overflow-hidden">
            <TerminalView processId={activeRun.id} initialContent={activeRunLog ?? undefined} />
          </CardContent>
        </Card>
      )}

      {pastRuns.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">Past Runs</h3>
          <div className="space-y-2">
            {pastRuns.map(run => (
              <div key={run.id}>
                <button
                  onClick={() => viewHistoryLog(run.id)}
                  className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors text-left text-sm"
                >
                  <Badge variant={run.status === 'crashed' ? 'destructive' : 'secondary'}>
                    {run.status}
                  </Badge>
                  <span className="text-muted-foreground">
                    {run.startedAt && formatRelativeTime(run.startedAt)}
                  </span>
                  <span className="text-muted-foreground">
                    {run.startedAt && formatDuration(run.startedAt, run.stoppedAt)}
                  </span>
                  {run.exitCode !== null && (
                    <span className="text-muted-foreground font-mono text-xs">
                      exit {run.exitCode}
                    </span>
                  )}
                  <ChevronRight className={`size-4 text-muted-foreground ml-auto transition-transform ${
                    selectedHistoryRunId === run.id ? 'rotate-90' : ''
                  }`} />
                </button>
                {selectedHistoryRunId === run.id && historyLog !== null && (
                  <div className="mt-2 h-[300px] rounded-lg overflow-hidden border border-border">
                    <TerminalView key={run.id} initialContent={historyLog} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
