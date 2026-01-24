import { useParams, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import type { Project } from '../types/database'
import FileTree from '../components/FileTree'
import LessonViewer from '../components/LessonViewer'
import Button from '../components/ui/Button'

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'lesson' | 'code'>('lesson')
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string>('')

  useEffect(() => {
    loadProject()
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
    setView('code')
    try {
      const content = await window.electronAPI.readFile(filePath)
      setFileContent(content)
    } catch (error) {
      console.error('Failed to read file:', error)
      setFileContent('Error loading file')
    }
  }

  if (loading) {
    return <div className="text-gray-400">Loading project...</div>
  }

  if (!project) {
    return <div className="text-gray-400">Project not found</div>
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-gray-700 pb-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/projects')}
            >
              ← Back
            </Button>
            <h2 className="text-2xl font-bold">{project.name}</h2>
          </div>
          {project.runCommand && (
            <Button variant="primary" size="sm">
              Run Project
            </Button>
          )}
        </div>
        <div className="flex gap-2 mb-3">
          {project.languages.map((lang) => (
            <span
              key={lang}
              className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-sm"
            >
              {lang}
            </span>
          ))}
          {project.frameworks.map((fw) => (
            <span
              key={fw}
              className="px-2 py-1 bg-purple-500/20 text-purple-400 rounded text-sm"
            >
              {fw}
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Button
            variant={view === 'lesson' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setView('lesson')}
          >
            Lesson
          </Button>
          <Button
            variant={view === 'code' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setView('code')}
          >
            Code
          </Button>
        </div>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden">
        <div className="w-64 border-r border-gray-700 overflow-auto">
          <FileTree
            projectPath={project.path}
            onFileSelect={handleFileSelect}
            selectedFile={selectedFile}
          />
        </div>

        <div className="flex-1 overflow-auto">
          {view === 'lesson' ? (
            <LessonViewer
              projectPath={project.path}
              lessonPath={project.lessonFile}
            />
          ) : (
            <div className="p-6">
              {selectedFile ? (
                <div>
                  <h3 className="text-lg font-semibold mb-4 text-gray-300">
                    {selectedFile.split('/').pop()}
                  </h3>
                  <pre className="bg-gray-900 p-4 rounded overflow-auto text-sm text-gray-300">
                    <code>{fileContent}</code>
                  </pre>
                </div>
              ) : (
                <div className="text-gray-400">Select a file to view its contents</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
