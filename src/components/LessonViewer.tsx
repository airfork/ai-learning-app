import { useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import DOMPurify from 'dompurify'

interface LessonViewerProps {
  projectPath: string
  lessonPath?: string | null
}

function escapeHtml(text: string): string {
  const escapeMap: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }
  return text.replace(/[&<>"']/g, (char) => escapeMap[char])
}

function renderMarkdown(content: string): string {
  let html = content
    .split('\n')
    .map((line) => {
      if (line.startsWith('# ')) {
        return `<h1 class="text-2xl font-bold mb-4 text-foreground">${escapeHtml(line.slice(2))}</h1>`
      } else if (line.startsWith('## ')) {
        return `<h2 class="text-xl font-semibold mb-3 text-foreground mt-6">${escapeHtml(line.slice(3))}</h2>`
      } else if (line.startsWith('### ')) {
        return `<h3 class="text-lg font-semibold mb-2 text-foreground mt-4">${escapeHtml(line.slice(4))}</h3>`
      } else if (line.startsWith('- ')) {
        return `<li class="ml-4 text-muted-foreground">${escapeHtml(line.slice(2))}</li>`
      } else if (line.startsWith('```')) {
        return line === '```' ? '</code></pre>' : '<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto"><code class="text-sm text-muted-foreground">'
      } else if (line.trim() === '') {
        return '<br/>'
      } else {
        return `<p class="mb-2 text-muted-foreground leading-relaxed">${escapeHtml(line)}</p>`
      }
    })
    .join('\n')

  html = html.replace(/(<li.*<\/li>\n)+/g, (match) => `<ul class="mb-4 list-disc list-inside space-y-1">${match}</ul>`)

  html = html.replace(/`([^`]+)`/g, (_match, code) => `<code class="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">${escapeHtml(code)}</code>`)

  html = html.replace(/\*\*([^*]+)\*\*/g, (_match, text) => `<strong class="font-semibold text-foreground">${escapeHtml(text)}</strong>`)

  html = html.replace(/\*([^*]+)\*/g, (_match, text) => `<em>${escapeHtml(text)}</em>`)

  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em'],
    ALLOWED_ATTR: ['class']
  })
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
    return <div className="text-muted-foreground p-4 text-sm">Loading lesson...</div>
  }

  if (!content) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <p className="text-muted-foreground">No lesson file found (LESSON.md or README.md)</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="max-w-3xl">
      <div dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
    </div>
  )
}
