import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { ArrowLeft, CheckCircle, Clock, AlertCircle, Loader2, RefreshCw, Square, Send, ChevronRight } from 'lucide-react'
import type { GenerationThread, GenerationTask, GenerationMessage } from '@/types/electron'

const TASK_STATUS_CONFIG: Record<GenerationTask['status'], { icon: React.ReactNode; color: string }> = {
  pending: { icon: <Clock className="size-4" />, color: 'text-muted-foreground' },
  running: { icon: <Loader2 className="size-4 animate-spin" />, color: 'text-primary' },
  complete: { icon: <CheckCircle className="size-4" />, color: 'text-green-500' },
  failed: { icon: <AlertCircle className="size-4" />, color: 'text-destructive' },
  cancelled: { icon: <Square className="size-4" />, color: 'text-muted-foreground' }
}

export default function InboxDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [thread, setThread] = useState<GenerationThread | null>(null)
  const [tasks, setTasks] = useState<GenerationTask[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [messages, setMessages] = useState<GenerationMessage[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [sendingMessage, setSendingMessage] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) return

    try {
      const [threadData, taskData, messageData] = await Promise.all([
        window.electronAPI.getGenerationThread(id),
        window.electronAPI.getGenerationTasks(id),
        window.electronAPI.getGenerationMessages(id)
      ])
      setThread(threadData)
      setTasks(taskData)
      setMessages(messageData)
    } catch (error) {
      console.error('Failed to load thread:', error)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Poll for updates while thread is active
  useEffect(() => {
    if (!thread) return
    if (['complete', 'error', 'needs_review', 'cancelled'].includes(thread.status)) return

    const interval = setInterval(loadData, 2000)
    return () => clearInterval(interval)
  }, [thread, loadData])

  async function handleRetryTask(taskId: string) {
    try {
      await window.electronAPI.retryGenerationTask(taskId)
      loadData()
    } catch (error) {
      console.error('Failed to retry task:', error)
    }
  }


  async function handleCancelGeneration() {
    if (!id) return
    setActionLoading(true)
    try {
      await window.electronAPI.cancelGeneration(id)
      loadData()
    } catch (error) {
      console.error('Failed to cancel generation:', error)
    } finally {
      setActionLoading(false)
    }
  }

  async function handleSendMessage() {
    if (!id || !newMessage.trim()) return

    setSendingMessage(true)
    try {
      await window.electronAPI.sendGenerationMessage(id, newMessage.trim())
      setNewMessage('')
      loadData()
    } catch (error) {
      console.error('Failed to send message:', error)
    } finally {
      setSendingMessage(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6 text-muted-foreground">Loading thread...</div>
    )
  }

  if (!thread) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={() => navigate('/inbox')}>
          <ArrowLeft className="size-4 mr-2" />
          Back to Inbox
        </Button>
        <p className="text-muted-foreground mt-4">Thread not found</p>
      </div>
    )
  }

  const completedTasks = tasks.filter(t => t.status === 'complete').length
  const totalTasks = tasks.length

  return (
    <div className="flex flex-col h-full p-6 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6 shrink-0">
        <Button variant="ghost" size="sm" onClick={() => navigate('/inbox')}>
          <ArrowLeft className="size-4" />
          Back
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-xl font-bold">Generation Request</h2>
            <Badge variant={
              thread.status === 'complete' ? 'outline' :
              thread.status === 'error' ? 'destructive' :
              thread.status === 'generating' || thread.status === 'verifying' ? 'default' :
              'secondary'
            } className="gap-1">
              {['planning', 'generating', 'verifying'].includes(thread.status) && (
                <Loader2 className="size-3 animate-spin" />
              )}
              {thread.status}
            </Badge>
          </div>
          {totalTasks > 0 && (
            <p className="text-sm text-muted-foreground">
              {completedTasks} of {totalTasks} tasks complete
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {['planning', 'generating', 'reviewing', 'verifying'].includes(thread.status) && tasks.length > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={handleCancelGeneration}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Square className="size-4" />
              )}
              Cancel
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={loadData}>
            <RefreshCw className="size-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Scrollable content area */}
      <div className="flex-1 overflow-y-auto">
        <div className="space-y-6 pb-6">
          {/* Prompt */}
          <Card>
            <CardHeader className="py-4">
              <CardTitle className="text-sm">User Prompt</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-sm">{thread.userPrompt}</p>
            </CardContent>
          </Card>

              {/* Messages */}
          <Card>
        <CardHeader className="py-4">
          <CardTitle className="text-sm">Conversation</CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-4">
          {/* Original prompt as first message */}
          <div className="flex gap-3">
            <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <span className="text-xs">U</span>
            </div>
            <div className="flex-1">
              <p className="text-sm">{thread.userPrompt}</p>
              <p className="text-xs text-muted-foreground mt-1">Original request</p>
            </div>
          </div>

          {/* Additional messages */}
          {messages.map((msg) => (
            <div key={msg.id} className="flex gap-3">
              <div className={`size-6 rounded-full flex items-center justify-center shrink-0 ${
                msg.role === 'user' ? 'bg-primary/10' : 'bg-muted'
              }`}>
                <span className="text-xs">{msg.role === 'user' ? 'U' : 'S'}</span>
              </div>
              <div className="flex-1">
                <p className={`text-sm ${msg.role === 'system' ? 'text-muted-foreground italic' : ''}`}>
                  {msg.content}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {new Date(msg.createdAt).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}

          {/* Message input - only show for active threads */}
          {['planning', 'generating', 'reviewing'].includes(thread.status) && (
            <div className="flex gap-2 pt-2 border-t">
              <Textarea
                placeholder="Add guidance to refine the generation..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="min-h-[60px] resize-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleSendMessage()
                  }
                }}
              />
              <Button
                size="sm"
                onClick={handleSendMessage}
                disabled={sendingMessage || !newMessage.trim()}
                className="self-end"
              >
                {sendingMessage ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </Button>
            </div>
          )}

          {/* Disabled state message */}
          {['complete', 'error', 'cancelled'].includes(thread.status) && (
            <p className="text-xs text-muted-foreground pt-2 border-t">
              Generation {thread.status}. Create a new request to generate another project.
            </p>
          )}
          </CardContent>
          </Card>

          {/* Plan (if available) - collapsible */}
          {thread.plan && (
            <Card>
              <details className="group">
                <summary className="flex items-center gap-2 cursor-pointer py-4 px-6 hover:bg-muted/50 transition-colors list-none">
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
                  <span className="text-sm font-semibold">Generation Plan</span>
                </summary>
                <CardContent className="pt-0">
                  <pre className="text-xs text-muted-foreground whitespace-pre-wrap font-mono bg-muted/50 p-3 rounded max-h-64 overflow-auto">
                    {thread.plan}
                  </pre>
                </CardContent>
              </details>
            </Card>
          )}

          {/* Tasks - collapsible */}
          <Card>
            <details className="group" open>
              <summary className="flex items-center gap-2 cursor-pointer py-4 px-6 hover:bg-muted/50 transition-colors list-none">
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
                <span className="text-sm font-semibold">Tasks ({tasks.length})</span>
                {tasks.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {tasks.filter(t => t.status === 'complete').length}/{tasks.length} complete
                  </span>
                )}
              </summary>
              <CardContent className="pt-0">
                {tasks.length === 0 ? (
                  <div className="py-6 text-center text-muted-foreground">
                    {thread.status === 'planning' ? (
                      <>
                        <Loader2 className="size-6 animate-spin mx-auto mb-2 text-primary" />
                        <p>Planning your project...</p>
                        <p className="text-xs mt-2">
                          Claude is analyzing your request and creating a project plan.
                        </p>
                      </>
                    ) : (
                      <>
                        <p>No tasks generated yet.</p>
                        <p className="text-xs mt-2">
                          Tasks will appear here once the planner has analyzed your request.
                        </p>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((task, index) => {
                      const statusConfig = TASK_STATUS_CONFIG[task.status]
                      return (
                        <div key={task.id} className="border rounded-lg p-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <span className={statusConfig.color}>
                                {statusConfig.icon}
                              </span>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium">
                                    {index + 1}. {task.taskType}
                                  </span>
                                  {task.iteration > 0 && (
                                    <Badge variant="outline" className="text-xs">
                                      Attempt {task.iteration + 1}
                                    </Badge>
                                  )}
                                </div>
                                {task.error && (
                                  <p className="text-xs text-destructive mt-1">
                                    Error: {task.error}
                                  </p>
                                )}
                              </div>
                            </div>
                            {task.status === 'failed' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleRetryTask(task.id)}
                              >
                                Retry
                              </Button>
                            )}
                          </div>
                          {(task.taskData && Object.keys(task.taskData).length > 0) && (
                            <pre className="text-xs text-muted-foreground bg-muted/50 p-2 rounded overflow-x-auto mt-2">
                              {JSON.stringify(task.taskData, null, 2)}
                            </pre>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </details>
          </Card>
        </div>
      </div>
    </div>
  )
}
