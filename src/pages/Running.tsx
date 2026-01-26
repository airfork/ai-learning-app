import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Terminal, Square, Play, X } from 'lucide-react'
import type { ProcessRecord } from '@/types/electron'
import TerminalView from '@/components/TerminalView'

export default function Running() {
  const navigate = useNavigate()
  const [processes, setProcesses] = useState<ProcessRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(null)

  const loadProcesses = useCallback(async () => {
    try {
      const allProcesses = await window.electronAPI.getRunningProcesses()
      setProcesses(allProcesses)

      // Reset selection if current selection is no longer valid
      setSelectedProcessId(current => {
        // If no current selection, select first process
        if (!current && allProcesses.length > 0) {
          return allProcesses[0].id
        }
        // If current selection is still valid, keep it
        if (current && allProcesses.some(p => p.id === current)) {
          return current
        }
        // Otherwise select first available or null
        return allProcesses.length > 0 ? allProcesses[0].id : null
      })
    } catch (error) {
      console.error('Failed to load processes:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadProcesses()
  }, [loadProcesses])

  // Listen for process events to refresh the list
  useEffect(() => {
    const cleanupExit = window.electronAPI.onProcessExit(() => {
      loadProcesses()
    })

    return () => {
      cleanupExit()
    }
  }, [loadProcesses])

  async function handleStopProcess(processId: string) {
    try {
      await window.electronAPI.stopProcess(processId)
      loadProcesses()
    } catch (error) {
      console.error('Failed to stop process:', error)
    }
  }

  if (loading) {
    return (
      <div className="p-6 text-muted-foreground">Loading processes...</div>
    )
  }

  return (
    <div className="flex flex-col h-full p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Running Processes</h2>
        <Badge variant="outline">
          {processes.length} {processes.length === 1 ? 'process' : 'processes'}
        </Badge>
      </div>

      {processes.length === 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="size-5 text-primary" />
              <CardTitle>No Running Processes</CardTitle>
            </div>
            <CardDescription>
              Start a project to see its output here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={() => navigate('/projects')}
            >
              <Play className="size-4 mr-2" />
              Go to Projects
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <Tabs
            value={selectedProcessId || processes[0]?.id}
            onValueChange={setSelectedProcessId}
            className="flex-1 flex flex-col"
          >
            <TabsList className="h-auto p-1 bg-muted/50 self-start">
              {processes.map((proc) => (
                <TabsTrigger
                  key={proc.id}
                  value={proc.id}
                  className="relative gap-2 pr-8"
                >
                  <Terminal className="size-4" />
                  <span className="max-w-[150px] truncate">
                    {proc.command.split('/').pop()?.split(' ')[0] || proc.command}
                  </span>
                  <Badge
                    variant={proc.status === 'running' ? 'default' : 'secondary'}
                    className="text-xs"
                  >
                    {proc.status}
                  </Badge>
                  {proc.status === 'running' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        handleStopProcess(proc.id)
                      }}
                      className="absolute right-1 p-0.5 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive"
                      title="Stop process"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>

            {processes.map((proc) => (
              <TabsContent
                key={proc.id}
                value={proc.id}
                className="flex-1 mt-4 overflow-hidden"
              >
                <Card className="h-full flex flex-col">
                  <CardHeader className="py-3 border-b">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-sm font-mono">
                          {proc.command}
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">
                          PID: {proc.pid} | CWD: {proc.cwd}
                        </CardDescription>
                      </div>
                      {proc.status === 'running' && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleStopProcess(proc.id)}
                        >
                          <Square className="size-4 mr-1" />
                          Stop
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 p-0 overflow-hidden">
                    <TerminalView processId={proc.id} />
                  </CardContent>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      )}
    </div>
  )
}
