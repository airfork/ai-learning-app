import { useParams, useNavigate } from 'react-router-dom'
import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import type { Project } from '../types/database'
import type { ProcessRecord, ChatMessage, LearningProgress } from '../types/electron'
import FileTree from '../components/FileTree'
import LessonViewer from '../components/LessonViewer'
import ChatInterface from '../components/ChatInterface'
import { CodeViewer } from '../components/CodeViewer'
import TerminalPanel from '../components/TerminalPanel'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ArrowLeft, Play, Square, BookOpen, Code, Loader2, MessageCircle, Clock, CheckCircle2, Circle, PanelLeftClose, PanelLeft, GripVertical, AlertTriangle } from 'lucide-react'

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string>('')
  const [runningProcess, setRunningProcess] = useState<ProcessRecord | null>(null)
  const [processLoading, setProcessLoading] = useState(false)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const [progress, setProgress] = useState<LearningProgress | null>(null)
  const [fileTreeCollapsed, setFileTreeCollapsed] = useState(false)
  const [fileTreeWidth, setFileTreeWidth] = useState(256)
  const [activeTab, setActiveTab] = useState('lesson')
  const [highlightLine, setHighlightLine] = useState<number | undefined>(undefined)

  const checkRunningProcess = useCallback(async () => {
    if (!id) return
    try {
      const processes = await window.electronAPI.getProcessesByProject(id)
      const running = processes.find(p => p.status === 'running')
      setRunningProcess(running || null)
    } catch (error) {
      console.error('Failed to check running processes:', error)
    }
  }, [id])

  useEffect(() => {
    loadProject()
    checkRunningProcess()
  }, [id, checkRunningProcess])

  // Listen for process exit events
  useEffect(() => {
    const cleanup = window.electronAPI.onProcessExit(() => {
      checkRunningProcess()
    })
    return cleanup
  }, [checkRunningProcess])

  // Load chat history
  useEffect(() => {
    async function loadChatHistory() {
      if (!id) return
      try {
        const history = await window.electronAPI.getChatHistory(id)
        setChatMessages(history.messages)
      } catch (error) {
        console.error('Failed to load chat history:', error)
      }
    }
    loadChatHistory()
  }, [id])

  // Record view and track time spent
  useEffect(() => {
    if (!id) return

    // Record the view
    window.electronAPI.recordView(id).then(setProgress).catch(console.error)

    // Track time spent - save every 30 seconds
    const interval = setInterval(() => {
      window.electronAPI.addTimeSpent(id, 30).then(setProgress).catch(console.error)
    }, 30000)

    return () => {
      clearInterval(interval)
      // Save any remaining time on unmount
      window.electronAPI.addTimeSpent(id, 5).catch(console.error)
    }
  }, [id])

  async function loadProject() {
    if (!id) return
    setLoading(true)
    try {
      const proj = await window.electronAPI.getProject(id)
      setProject(proj)
    } catch (error) {
      console.error('Failed to load project:', error)
    } finally {
      setLoading(false)
    }
  }

  async function handleFileSelect(filePath: string) {
    setSelectedFile(filePath)
    try {
      const content = await window.electronAPI.readFile(filePath)
      setFileContent(content)
    } catch (error) {
      console.error('Failed to read file:', error)
      setFileContent('Error loading file')
    }
  }

  async function handleFileClick(filePath: string, line?: number) {
    try {
      const exists = await window.electronAPI.fileExists(filePath)
      if (!exists) {
        toast.error(`File not found: ${filePath}`)
        return
      }

      const content = await window.electronAPI.readFile(filePath)
      setSelectedFile(filePath)
      setFileContent(content)
      setHighlightLine(line)
      setActiveTab('code')
    } catch (error) {
      console.error('Failed to open file:', error)
      toast.error('Failed to open file')
    }
  }

  async function handleRunProject() {
    if (!project || !project.runCommand) return

    setProcessLoading(true)
    try {
      await window.electronAPI.startProcess(
        project.id,
        project.runCommand,
        project.path
      )
      // Refresh process status
      await checkRunningProcess()
    } catch (error) {
      console.error('Failed to start process:', error)
    } finally {
      setProcessLoading(false)
    }
  }

  async function handleStopProject() {
    if (!runningProcess) return

    setProcessLoading(true)
    try {
      await window.electronAPI.stopProcess(runningProcess.id)
      setRunningProcess(null)
    } catch (error) {
      console.error('Failed to stop process:', error)
    } finally {
      setProcessLoading(false)
    }
  }

  async function handleToggleLessonComplete() {
    if (!id || !progress) return
    try {
      const updated = await window.electronAPI.markLessonComplete(id, !progress.lessonCompleted)
      setProgress(updated)
    } catch (error) {
      console.error('Failed to toggle lesson completion:', error)
    }
  }

  function formatTimeSpent(seconds: number): string {
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    const remainingMins = minutes % 60
    return `${hours}h ${remainingMins}m`
  }

  // Handle resize drag
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()

    const startX = e.clientX
    const startWidth = fileTreeWidth

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = startWidth + (e.clientX - startX)
      // Clamp between 150 and 500px
      setFileTreeWidth(Math.min(500, Math.max(150, newWidth)))
    }

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [fileTreeWidth])

  async function handleSendChatMessage(message: string) {
    if (!project) return

    // Add user message to UI immediately
    const userMessage: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: message,
      timestamp: new Date().toISOString()
    }
    setChatMessages(prev => [...prev, userMessage])
    setChatLoading(true)

    try {
      // Send to backend (this will save both user and assistant messages)
      await window.electronAPI.sendChatMessage(
        project.id,
        project.path,
        message
      )

      // Refresh chat history to get the actual saved messages
      const history = await window.electronAPI.getChatHistory(project.id)
      setChatMessages(history.messages)
    } catch (error) {
      console.error('Failed to send message:', error)
      // Remove the temporary user message on error
      setChatMessages(prev => prev.filter(m => m.id !== userMessage.id))
    } finally {
      setChatLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6 text-muted-foreground">Loading project...</div>
    )
  }

  if (!project) {
    return (
      <div className="p-6 text-muted-foreground">Project not found</div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-border p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/projects')}
            >
              <ArrowLeft className="size-4" />
              Back
            </Button>
            <h2 className="text-xl font-bold">{project.name}</h2>
            {project.verificationStatus === 'failed' && (
              <Badge variant="outline" className="text-yellow-500 border-yellow-500/50 gap-1">
                <AlertTriangle className="size-3" />
                May not run
              </Badge>
            )}
          </div>
          {project.runCommand && (
            runningProcess ? (
              <Button
                size="sm"
                variant="destructive"
                onClick={handleStopProject}
                disabled={processLoading}
              >
                {processLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Square className="size-4" />
                )}
                Stop
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={handleRunProject}
                disabled={processLoading}
              >
                {processLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Play className="size-4" />
                )}
                Run Project
              </Button>
            )
          )}
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            {project.languages.map((lang) => (
              <Badge key={lang} variant="outline">
                {lang}
              </Badge>
            ))}
            {project.frameworks.map((fw) => (
              <Badge key={fw} variant="secondary">
                {fw}
              </Badge>
            ))}
          </div>
          {progress && (
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-1">
                <Clock className="size-4" />
                <span>{formatTimeSpent(progress.timeSpent)}</span>
              </div>
              <button
                onClick={handleToggleLessonComplete}
                className="flex items-center gap-1 hover:text-foreground transition-colors"
              >
                {progress.lessonCompleted ? (
                  <>
                    <CheckCircle2 className="size-4 text-green-500" />
                    <span className="text-green-500">Completed</span>
                  </>
                ) : (
                  <>
                    <Circle className="size-4" />
                    <span>Mark Complete</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* File Tree Sidebar */}
        {!fileTreeCollapsed && (
          <>
            <div
              className="border-r border-border flex flex-col"
              style={{ width: fileTreeWidth }}
            >
              <div className="flex items-center justify-between p-2 border-b border-border">
                <span className="text-xs font-medium text-muted-foreground uppercase">Files</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="size-6 p-0 cursor-pointer"
                  onClick={() => setFileTreeCollapsed(true)}
                >
                  <PanelLeftClose className="size-4" />
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-2">
                  <FileTree
                    projectPath={project.path}
                    onFileSelect={handleFileSelect}
                    selectedFile={selectedFile}
                  />
                </div>
              </ScrollArea>
            </div>

            {/* Resizable divider */}
            <div
              className="w-1 bg-border hover:bg-primary/50 cursor-col-resize flex items-center justify-center group transition-colors"
              onMouseDown={handleResizeStart}
            >
              <GripVertical className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </>
        )}

        {/* Collapsed file tree toggle */}
        {fileTreeCollapsed && (
          <div className="border-r border-border p-2">
            <Button
              variant="ghost"
              size="sm"
              className="size-8 p-0 cursor-pointer"
              onClick={() => setFileTreeCollapsed(false)}
            >
              <PanelLeft className="size-4" />
            </Button>
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-hidden">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
            <div className="border-b border-border px-4">
              <TabsList className="bg-transparent h-12">
                <TabsTrigger value="lesson" className="gap-2">
                  <BookOpen className="size-4" />
                  Lesson
                </TabsTrigger>
                <TabsTrigger value="code" className="gap-2">
                  <Code className="size-4" />
                  Code
                </TabsTrigger>
                <TabsTrigger value="chat" className="gap-2">
                  <MessageCircle className="size-4" />
                  Chat
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="lesson" className="flex-1 overflow-hidden m-0 flex flex-col">
              <div className="flex-1 overflow-auto p-4">
                <LessonViewer
                  projectPath={project.path}
                  lessonPath={project.lessonFile}
                  onFileClick={handleFileClick}
                />
              </div>
              <TerminalPanel projectId={project.id} runningProcess={runningProcess} />
            </TabsContent>

            <TabsContent value="code" className="flex-1 overflow-auto m-0 p-4">
              {selectedFile ? (
                <ScrollArea className="h-[calc(100vh-250px)]">
                  <CodeViewer
                    filename={selectedFile}
                    content={fileContent}
                    highlightLine={highlightLine}
                    onHighlightComplete={(completedLine) => {
                      if (completedLine === highlightLine) {
                        setHighlightLine(undefined)
                      }
                    }}
                  />
                </ScrollArea>
              ) : (
                <div className="text-center text-muted-foreground py-12">
                  Select a file from the tree to view its contents
                </div>
              )}
            </TabsContent>

            <TabsContent value="chat" className="flex-1 overflow-hidden m-0 p-4">
              <ChatInterface
                messages={chatMessages}
                onSendMessage={handleSendChatMessage}
                isLoading={chatLoading}
                placeholder="Ask about this project's code, concepts, or how things work..."
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
