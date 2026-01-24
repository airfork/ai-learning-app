import { useState, useEffect } from 'react'

interface LessonViewerProps {
  projectPath: string
  lessonPath?: string | null
}

function renderMarkdown(content: string): string {
  let html = content
    .split('\n')
    .map((line) => {
      if (line.startsWith('# ')) {
        return `<h1 class="text-3xl font-bold mb-4 text-white">${line.slice(2)}</h1>`
      } else if (line.startsWith('## ')) {
        return `<h2 class="text-2xl font-bold mb-3 text-white">${line.slice(3)}</h2>`
      } else if (line.startsWith('### ')) {
        return `<h3 class="text-xl font-bold mb-2 text-white">${line.slice(4)}</h3>`
      } else if (line.startsWith('- ')) {
        return `<li class="ml-4 text-gray-300">${line.slice(2)}</li>`
      } else if (line.trim() === '') {
        return '<br/>'
      } else {
        return `<p class="mb-2 text-gray-300">${line}</p>`
      }
    })
    .join('\n')

  html = html.replace(/(<li.*<\/li>\n)+/g, (match) => `<ul class="mb-4 list-disc list-inside">${match}</ul>`)

  return html
}

export default function LessonViewer({ projectPath, lessonPath }: LessonViewerProps) {
  const [content, setContent] = useState<string>('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadLesson()
  }, [projectPath, lessonPath])

  async function loadLesson() {
    setLoading(true)
    try {
      let fileToRead: string | null = null

      if (lessonPath) {
        const exists = await window.electronAPI.fileExists(lessonPath)
        if (exists) {
          fileToRead = lessonPath
        }
      }

      if (!fileToRead) {
        const lessonMdPath = `${projectPath}/LESSON.md`
        const lessonExists = await window.electronAPI.fileExists(lessonMdPath)
        if (lessonExists) {
          fileToRead = lessonMdPath
        }
      }

      if (!fileToRead) {
        const readmePath = `${projectPath}/README.md`
        const readmeExists = await window.electronAPI.fileExists(readmePath)
        if (readmeExists) {
          fileToRead = readmePath
        }
      }

      if (fileToRead) {
        const text = await window.electronAPI.readFile(fileToRead)
        setContent(text)
      } else {
        setContent('')
      }
    } catch (error) {
      console.error('Failed to load lesson:', error)
      setContent('')
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <div className="text-gray-400 p-4">Loading lesson...</div>
  }

  if (!content) {
    return <div className="text-gray-400 p-4">No lesson file found</div>
  }

  return (
    <div className="prose prose-invert max-w-none p-6">
      <div dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
    </div>
  )
}
