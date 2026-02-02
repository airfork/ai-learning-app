import { useState, useEffect, useRef } from 'react'
import { FileIcon } from '@/lib/file-icons'
import { highlightCode } from '@/lib/syntax-highlighter'
import { cn } from '@/lib/utils'
import { Loader2 } from 'lucide-react'
import DOMPurify from 'dompurify'

interface CodeViewerProps {
  filename: string
  content: string
  className?: string
  highlightLine?: number
  onHighlightComplete?: (completedLine: number) => void
}

export function CodeViewer({ filename, content, className, highlightLine, onHighlightComplete }: CodeViewerProps) {
  const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef(false)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    // Reset state when content/filename changes
    setIsLoading(true)
    setError(null)
    setHighlightedHtml(null)
    abortRef.current = false

    async function highlight() {
      try {
        const html = await highlightCode(content, filename)

        // Check if we should abort (component unmounted or new request started)
        if (abortRef.current) return

        setHighlightedHtml(html)
        setError(null)
      } catch (err) {
        if (abortRef.current) return

        console.error('Syntax highlighting failed:', err)
        setError('Failed to highlight code')
      } finally {
        if (!abortRef.current) {
          setIsLoading(false)
        }
      }
    }

    highlight()

    // Cleanup - abort if component unmounts or deps change
    return () => {
      abortRef.current = true
    }
  }, [content, filename])

  useEffect(() => {
    if (!scrollContainerRef.current || !highlightedHtml) return
    if (!highlightLine) return

    const LINE_HEIGHT_PX = 20
    const scrollPosition = (highlightLine - 1) * LINE_HEIGHT_PX

    scrollContainerRef.current.scrollTo({
      top: scrollPosition,
      behavior: 'smooth'
    })

    const codeElement = scrollContainerRef.current.querySelector('code')
    if (codeElement) {
      const lineElements = codeElement.querySelectorAll('.line')

      if (!lineElements.length) {
        console.warn('CodeViewer: No .line elements found in Shiki output. Shiki version may have changed. See Decision Log line 24.')
        if (onHighlightComplete && highlightLine) {
          onHighlightComplete(highlightLine)
        }
        return
      }

      if (highlightLine - 1 < 0 || highlightLine - 1 >= lineElements.length) {
        scrollContainerRef.current.scrollTo({ top: scrollContainerRef.current.scrollHeight, behavior: 'smooth' })
        if (onHighlightComplete && highlightLine) {
          onHighlightComplete(highlightLine)
        }
        return
      }

      const targetLine = lineElements[highlightLine - 1] as HTMLElement
      if (targetLine) {
        targetLine.classList.add('line-highlight')

        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current)
        }

        timeoutRef.current = setTimeout(() => {
          targetLine.classList.remove('line-highlight')
          if (onHighlightComplete) {
            onHighlightComplete(highlightLine)
          }
        }, 2000)
      }
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      const codeElement = scrollContainerRef.current?.querySelector('code')
      if (codeElement) {
        codeElement.querySelectorAll('.line-highlight').forEach(el => {
          el.classList.remove('line-highlight')
        })
      }
    }
  }, [highlightLine, highlightedHtml, onHighlightComplete])

  // Get just the filename from a path
  const displayName = filename.split('/').pop() || filename

  return (
    <div className={cn('rounded-lg border border-border overflow-hidden', className)}>
      {/* Header with file icon and name */}
      <div className="flex items-center gap-2 px-4 py-2 bg-muted/50 border-b border-border">
        <FileIcon filename={displayName} size="md" />
        <span className="text-sm font-mono text-foreground">{displayName}</span>
      </div>

      {/* Code content */}
      <div ref={scrollContainerRef} className="overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          // Fallback to plain text on error
          <pre className="p-4 text-sm font-mono text-muted-foreground whitespace-pre-wrap">
            <code>{content}</code>
          </pre>
        ) : highlightedHtml ? (
          <div
            className="p-4 text-sm [&_.shiki]:bg-transparent [&_pre]:m-0 [&_pre]:p-0 [&_code]:block [&_.line-highlight]:bg-yellow-500/30 [&_.line-highlight]:animate-[fadeOut_2s_ease-in-out]"
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(highlightedHtml) }}
          />
        ) : (
          // Fallback if no HTML generated
          <pre className="p-4 text-sm font-mono text-muted-foreground whitespace-pre-wrap">
            <code>{content}</code>
          </pre>
        )}
      </div>
    </div>
  )
}
