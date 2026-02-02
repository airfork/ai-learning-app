import { useState, useEffect, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { highlightCode } from '@/lib/syntax-highlighter'
import DOMPurify from 'dompurify'

interface LessonViewerProps {
  projectPath: string
  lessonPath?: string | null
  onFileClick?: (filePath: string, line?: number) => void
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

// Plain text code template used for non-highlighted code blocks
// Centralized to ensure consistent styling across all fallback cases
const PLAIN_CODE_TEMPLATE = (code: string) =>
  `<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto"><code class="text-sm text-muted-foreground">${escapeHtml(code)}</code></pre>`

/**
 * Parses code blocks from markdown lines and applies syntax highlighting.
 * State machine accumulates lines between ``` fences, then calls async highlighter.
 * Returns array where code blocks are replaced with highlighted HTML.
 */
async function parseCodeBlocks(lines: string[]): Promise<string[]> {
  const result: string[] = []
  let inCodeBlock = false
  let codeBlockLang = ''
  let codeBlockLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        // Closing fence - highlight accumulated code
        const code = codeBlockLines.join('\n')
        let highlightedHtml = ''

        if (codeBlockLang) {
          try {
            const highlighted = await highlightCode(code, 'file.' + codeBlockLang)
            highlightedHtml = `<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto">${highlighted}</pre>`
          } catch (error) {
            console.error('Failed to highlight code block:', error)
            highlightedHtml = PLAIN_CODE_TEMPLATE(code)
          }
        } else {
          highlightedHtml = PLAIN_CODE_TEMPLATE(code)
        }

        result.push(highlightedHtml)
        inCodeBlock = false
        codeBlockLines = []
        codeBlockLang = ''
      } else {
        // Opening fence
        const lang = line.slice(3).trim()
        codeBlockLang = lang
        inCodeBlock = true
      }
    } else if (inCodeBlock) {
      codeBlockLines.push(line)
    } else {
      result.push(line)
    }
  }

  // Handle unclosed code blocks
  if (inCodeBlock) {
    console.warn('Unclosed code block in lesson, rendering as plain text')
    result.push(PLAIN_CODE_TEMPLATE(codeBlockLines.join('\n')))
  }

  return result
}

/**
 * Renders GFM-style pipe tables as HTML.
 */
function renderTable(lines: string[]): string {
  const rows = lines.map(line =>
    line.split('|').slice(1, -1).map(cell => cell.trim())
  )

  // Skip separator rows (contain only dashes, colons, spaces)
  const dataRows = rows.filter(row =>
    !row.every(cell => /^[-:\s]+$/.test(cell))
  )

  if (dataRows.length === 0) return ''

  const headerRow = dataRows[0]
  const bodyRows = dataRows.slice(1)

  let html = '<table class="w-full my-4 text-sm border-collapse">'
  html += '<thead><tr>'
  for (const cell of headerRow) {
    html += `<th class="border border-border px-3 py-2 text-left font-semibold text-foreground bg-secondary">${escapeHtml(cell)}</th>`
  }
  html += '</tr></thead>'

  if (bodyRows.length > 0) {
    html += '<tbody>'
    for (const row of bodyRows) {
      html += '<tr>'
      for (const cell of row) {
        html += `<td class="border border-border px-3 py-2 text-muted-foreground">${escapeHtml(cell)}</td>`
      }
      html += '</tr>'
    }
    html += '</tbody>'
  }

  html += '</table>'
  return html
}

/**
 * Applies inline formatting (code, bold, italic, links) only outside <pre> blocks.
 * Splitting on <pre> prevents backticks/asterisks inside code blocks from being
 * re-interpreted as inline formatting. Text is already HTML-escaped from the line
 * processing stage, so captured groups are NOT re-escaped here.
 */
function applyInlineFormatting(html: string): string {
  const segments = html.split(/(<pre[\s\S]*?<\/pre>)/g)

  return segments.map(segment => {
    if (segment.startsWith('<pre')) return segment

    let formatted = segment

    // Inline code
    formatted = formatted.replace(/`([^`]+)`/g, (_match, code) =>
      `<code class="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">${code}</code>`)

    // Bold (must come before italic)
    formatted = formatted.replace(/\*\*([^*]+)\*\*/g, (_match, text) =>
      `<strong class="font-semibold text-foreground">${text}</strong>`)

    // Italic
    formatted = formatted.replace(/\*([^*]+)\*/g, (_match, text) =>
      `<em>${text}</em>`)

    // Strikethrough
    formatted = formatted.replace(/~~([^~]+)~~/g, (_match, text) =>
      `<del class="text-muted-foreground/60">${text}</del>`)

    // Links: [text](url) — file links and external URLs
    formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, linkText, href) => {
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-primary underline">${linkText}</a>`
      }
      const lineMatch = href.match(/#L(\d+)$/)
      const filePath = lineMatch ? href.slice(0, href.lastIndexOf('#L')) : href
      const lineNumber = lineMatch ? lineMatch[1] : null
      const dataAttrs = lineNumber
        ? `data-file-path="${filePath}" data-line="${lineNumber}"`
        : `data-file-path="${filePath}"`
      return `<a href="#" ${dataAttrs} class="text-primary underline file-link">${linkText}</a>`
    })

    return formatted
  }).join('')
}

/**
 * Converts markdown text to sanitized HTML with syntax highlighting.
 * Async to support code block highlighting via Shiki.
 * Returns HTML string safe for dangerouslySetInnerHTML.
 */
async function renderMarkdown(content: string): Promise<string> {
  const lines = content.split('\n')
  const parsedLines = await parseCodeBlocks(lines)
  const htmlParts: string[] = []

  let previousLineWasEmpty = false
  let tableLines: string[] = []

  for (const line of parsedLines) {
    // Check if this line is a table row
    const isTableRow = line.trimStart().startsWith('|') && line.trimEnd().endsWith('|')

    if (isTableRow) {
      tableLines.push(line)
      previousLineWasEmpty = false
      continue
    }

    // Flush accumulated table lines when hitting a non-table line
    if (tableLines.length > 0) {
      htmlParts.push(renderTable(tableLines))
      tableLines = []
      previousLineWasEmpty = false
    }

    // Skip lines already processed as code blocks
    if (line.startsWith('<pre')) {
      htmlParts.push(line)
      previousLineWasEmpty = false
    // Headings — check longest prefix first to avoid '# ' matching '## '
    } else if (line.startsWith('###### ')) {
      htmlParts.push(`<h6 class="text-xs font-semibold mb-1 text-foreground mt-2 uppercase tracking-wide">${escapeHtml(line.slice(7))}</h6>`)
      previousLineWasEmpty = false
    } else if (line.startsWith('##### ')) {
      htmlParts.push(`<h5 class="text-sm font-semibold mb-1 text-foreground mt-2">${escapeHtml(line.slice(6))}</h5>`)
      previousLineWasEmpty = false
    } else if (line.startsWith('#### ')) {
      htmlParts.push(`<h4 class="text-base font-semibold mb-2 text-foreground mt-3">${escapeHtml(line.slice(5))}</h4>`)
      previousLineWasEmpty = false
    } else if (line.startsWith('### ')) {
      htmlParts.push(`<h3 class="text-lg font-semibold mb-2 text-foreground mt-4">${escapeHtml(line.slice(4))}</h3>`)
      previousLineWasEmpty = false
    } else if (line.startsWith('## ')) {
      htmlParts.push(`<h2 class="text-xl font-semibold mb-3 text-foreground mt-6">${escapeHtml(line.slice(3))}</h2>`)
      previousLineWasEmpty = false
    } else if (line.startsWith('# ')) {
      htmlParts.push(`<h1 class="text-2xl font-bold mb-4 text-foreground">${escapeHtml(line.slice(2))}</h1>`)
      previousLineWasEmpty = false
    // Horizontal rule
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      htmlParts.push('<hr class="my-6 border-border" />')
      previousLineWasEmpty = false
    // Blockquote
    } else if (line.startsWith('> ')) {
      htmlParts.push(`<blockquote class="border-l-4 border-primary/50 pl-4 my-3 text-muted-foreground italic">${escapeHtml(line.slice(2))}</blockquote>`)
      previousLineWasEmpty = false
    // Ordered list item
    } else if (/^\d+\.\s/.test(line)) {
      const text = line.replace(/^\d+\.\s/, '')
      htmlParts.push(`<li class="ml-4 text-muted-foreground" data-list="ol">${escapeHtml(text)}</li>`)
      previousLineWasEmpty = false
    // Unordered list item
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      htmlParts.push(`<li class="ml-4 text-muted-foreground">${escapeHtml(line.slice(2))}</li>`)
      previousLineWasEmpty = false
    } else if (line.trim() === '') {
      if (!previousLineWasEmpty) {
        htmlParts.push('<br/>')
        previousLineWasEmpty = true
      }
    } else {
      htmlParts.push(`<p class="mb-2 text-muted-foreground leading-relaxed">${escapeHtml(line)}</p>`)
      previousLineWasEmpty = false
    }
  }

  // Flush any remaining table at end of content
  if (tableLines.length > 0) {
    htmlParts.push(renderTable(tableLines))
  }

  let html = htmlParts.join('\n')

  // Wrap consecutive list items in <ul> or <ol>
  html = html.replace(/(<li[^>]*>.*<\/li>\n)+/g, (match) => {
    const isOrdered = match.includes('data-list="ol"')
    if (isOrdered) {
      // Remove the data-list markers and wrap in <ol>
      const cleaned = match.replace(/ data-list="ol"/g, '')
      return `<ol class="mb-4 list-decimal list-inside space-y-1">${cleaned}</ol>`
    }
    return `<ul class="mb-4 list-disc list-inside space-y-1">${match}</ul>`
  })

  // Apply inline formatting only outside <pre> blocks to avoid
  // backticks/asterisks in code blocks creating nested elements
  html = applyInlineFormatting(html)

  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'ul', 'ol', 'li', 'pre', 'code', 'strong', 'em', 'del', 'blockquote', 'span', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['class', 'style', 'href', 'target', 'rel', 'data-file-path', 'data-line']
  })
}

export default function LessonViewer({ projectPath, lessonPath, onFileClick }: LessonViewerProps) {
  const [content, setContent] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [renderedHtml, setRenderedHtml] = useState<string>('')
  const abortRef = useRef(false)

  useEffect(() => {
    loadLesson()
  }, [projectPath, lessonPath])

  useEffect(() => {
    abortRef.current = false

    async function render() {
      if (content) {
        const html = await renderMarkdown(content)
        if (!abortRef.current) {
          setRenderedHtml(html)
        }
      }
    }
    render()
    return () => { abortRef.current = true }
  }, [content])

  /**
   * Event delegation handler for file link clicks.
   * Component-level scoping avoids global ID tracking or ref management.
   * Extracts file path and line number from data attributes, resolves relative paths.
   */
  function handleLinkClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (target.tagName === 'A' && target.classList.contains('file-link')) {
      e.preventDefault()
      const filePath = target.getAttribute('data-file-path')
      const lineStr = target.getAttribute('data-line')

      if (filePath && onFileClick) {
        // Manual path joining for browser context (no Node.js path API)
        // Detect absolute paths cross-platform: Unix starts with '/', Windows starts with drive letter (C:, D:, etc.)
        const isAbsolute = filePath.startsWith('/') || /^[A-Za-z]:/.test(filePath)
        const resolvedPath = isAbsolute ? filePath : projectPath + '/' + filePath
        const line = lineStr ? parseInt(lineStr, 10) : undefined
        // Clamp line numbers to valid range (1-indexed, minimum 1)
        // L0 links would produce invalid scroll position (-20px)
        const validLine = line !== undefined && line < 1 ? 1 : line
        onFileClick(resolvedPath, validLine)
      }
    }
  }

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
    <div className="max-w-3xl" onClick={handleLinkClick}>
      <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
    </div>
  )
}
