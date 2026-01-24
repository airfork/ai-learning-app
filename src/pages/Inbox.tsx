import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Plus, Sparkles, Loader2, Trash2, Clock, CheckCircle, AlertCircle, PlayCircle, Square } from 'lucide-react'
import type { GenerationThread } from '@/types/electron'

const STATUS_CONFIG: Record<GenerationThread['status'], { label: string; icon: React.ReactNode; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  planning: { label: 'Planning', icon: <Clock className="size-3" />, variant: 'outline' },
  generating: { label: 'Generating', icon: <Loader2 className="size-3 animate-spin" />, variant: 'default' },
  reviewing: { label: 'Reviewing', icon: <PlayCircle className="size-3" />, variant: 'secondary' },
  complete: { label: 'Complete', icon: <CheckCircle className="size-3" />, variant: 'outline' },
  needs_review: { label: 'Needs Review', icon: <AlertCircle className="size-3" />, variant: 'secondary' },
  error: { label: 'Error', icon: <AlertCircle className="size-3" />, variant: 'destructive' },
  cancelled: { label: 'Cancelled', icon: <Square className="size-3" />, variant: 'secondary' }
}

export default function Inbox() {
  const navigate = useNavigate()
  const [threads, setThreads] = useState<GenerationThread[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [newPrompt, setNewPrompt] = useState('')
  const [creating, setCreating] = useState(false)

  const loadThreads = useCallback(async () => {
    try {
      const allThreads = await window.electronAPI.getGenerationThreads()
      setThreads(allThreads)
    } catch (error) {
      console.error('Failed to load threads:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadThreads()
  }, [loadThreads])

  async function handleCreateThread() {
    if (!newPrompt.trim()) return

    setCreating(true)
    try {
      await window.electronAPI.createGenerationThread(newPrompt.trim())
      setNewPrompt('')
      setDialogOpen(false)
      loadThreads()
    } catch (error) {
      console.error('Failed to create thread:', error)
    } finally {
      setCreating(false)
    }
  }

  async function handleDeleteThread(id: string) {
    if (!confirm('Are you sure you want to delete this request?')) return

    try {
      await window.electronAPI.deleteGenerationThread(id)
      loadThreads()
    } catch (error) {
      console.error('Failed to delete thread:', error)
    }
  }

  function formatDate(dateStr: string) {
    const date = new Date(dateStr)
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (loading) {
    return (
      <div className="p-6 text-muted-foreground">Loading inbox...</div>
    )
  }

  return (
    <div className="flex flex-col h-full p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Inbox</h2>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="size-4" />
              New Project Request
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>New Project Request</DialogTitle>
              <DialogDescription>
                Describe the project you want to learn from. The AI will generate a complete project with lessons.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Textarea
                placeholder="Example: A simple todo app in React with localStorage persistence, teaching state management and CRUD operations..."
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                className="min-h-[150px]"
              />
              <p className="text-xs text-muted-foreground mt-2">
                Be specific about technologies, concepts to teach, and complexity level.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateThread} disabled={creating || !newPrompt.trim()}>
                {creating ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" />
                    Create Request
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {threads.length === 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 text-primary" />
              <CardTitle>Project Generation Queue</CardTitle>
            </div>
            <CardDescription>
              Submit ideas for AI-generated learning projects. They'll be built in the background.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              No pending requests. Click "New Project Request" to describe a project idea.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ScrollArea className="flex-1">
          <div className="space-y-3 pr-4">
            {threads.map((thread) => {
              const statusConfig = STATUS_CONFIG[thread.status]
              return (
                <Card
                  key={thread.id}
                  className="cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => navigate(`/inbox/${thread.id}`)}
                >
                  <CardHeader className="py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <Badge variant={statusConfig.variant} className="gap-1">
                            {statusConfig.icon}
                            {statusConfig.label}
                          </Badge>
                          {thread.iterationCount > 0 && (
                            <Badge variant="outline" className="text-xs">
                              Iteration {thread.iterationCount}
                            </Badge>
                          )}
                          {thread.qualityScore !== null && (
                            <Badge variant="outline" className="text-xs">
                              Score: {thread.qualityScore.toFixed(1)}
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-foreground line-clamp-2">
                          {thread.userPrompt}
                        </p>
                        <p className="text-xs text-muted-foreground mt-2">
                          {formatDate(thread.createdAt)}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteThread(thread.id)
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </CardHeader>
                </Card>
              )
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}
