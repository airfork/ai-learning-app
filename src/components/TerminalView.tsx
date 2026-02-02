import { useEffect, useRef, useState, useCallback } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import '@xterm/xterm/css/xterm.css'

interface TerminalViewProps {
  processId?: string
  initialContent?: string
}

export default function TerminalView({ processId, initialContent }: TerminalViewProps) {
  const terminalRef = useRef<HTMLDivElement>(null)
  const terminalInstance = useRef<Terminal | null>(null)
  const fitAddon = useRef<FitAddon | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const pendingOutput = useRef<string[]>([])
  const lastInitialContent = useRef<{ processId?: string; content: string } | null>(null)

  // Check if container has valid dimensions
  const hasValidDimensions = useCallback(() => {
    if (!terminalRef.current) return false
    const { width, height } = terminalRef.current.getBoundingClientRect()
    return width > 0 && height > 0
  }, [])

  // Safely call fit
  const safeFit = useCallback(() => {
    if (!fitAddon.current || !hasValidDimensions()) return
    try {
      fitAddon.current.fit()
    } catch {
      // Ignore fit errors
    }
  }, [hasValidDimensions])

  // Watch for container becoming visible
  useEffect(() => {
    if (!terminalRef.current) return

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        if (width > 0 && height > 0 && !isVisible) {
          setIsVisible(true)
        }
      }
    })

    observer.observe(terminalRef.current)

    // Check immediately in case already visible
    if (hasValidDimensions() && !isVisible) {
      setIsVisible(true)
    }

    return () => observer.disconnect()
  }, [hasValidDimensions, isVisible])

  // Initialize terminal only when container is visible
  useEffect(() => {
    if (!terminalRef.current || !isVisible || terminalInstance.current) return

    const terminal = new Terminal({
      theme: {
        background: '#1a1a2e',
        foreground: '#e0e0e0',
        cursor: '#6366f1',
        cursorAccent: '#1a1a2e',
        selectionBackground: '#6366f180',
        black: '#1a1a2e',
        red: '#ff5555',
        green: '#50fa7b',
        yellow: '#f1fa8c',
        blue: '#6366f1',
        magenta: '#ff79c6',
        cyan: '#8be9fd',
        white: '#f8f8f2',
        brightBlack: '#6272a4',
        brightRed: '#ff6e6e',
        brightGreen: '#69ff94',
        brightYellow: '#ffffa5',
        brightBlue: '#818cf8',
        brightMagenta: '#ff92df',
        brightCyan: '#a4ffff',
        brightWhite: '#ffffff'
      },
      fontFamily: 'JetBrains Mono, Menlo, Monaco, Courier New, monospace',
      fontSize: 13,
      lineHeight: 1.2,
      cursorBlink: false,
      cursorStyle: 'bar',
      cursorWidth: 0,
      cursorInactiveStyle: 'none',
      disableStdin: true,
      convertEol: true,
      scrollback: 5000
    })

    const fit = new FitAddon()
    terminal.loadAddon(fit)

    const webLinks = new WebLinksAddon((_event, uri) => {
      window.electronAPI.openExternal(uri)
    })
    terminal.loadAddon(webLinks)

    terminal.open(terminalRef.current)
    terminalInstance.current = terminal
    fitAddon.current = fit

    // Fit after a short delay to ensure DOM is ready
    requestAnimationFrame(() => {
      safeFit()
      // Write any pending output that arrived before terminal was ready
      for (const data of pendingOutput.current) {
        terminal.write(data)
      }
      pendingOutput.current = []
    })

    let cancelled = false
    if ('fonts' in document && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) safeFit()
      })
    }

    const handleResize = () => safeFit()
    window.addEventListener('resize', handleResize)

    const resizeObserver = new ResizeObserver(() => safeFit())
    resizeObserver.observe(terminalRef.current)

    return () => {
      cancelled = true
      window.removeEventListener('resize', handleResize)
      resizeObserver.disconnect()
      terminal.dispose()
      terminalInstance.current = null
      fitAddon.current = null
    }
  }, [isVisible, safeFit])

  // Apply initial content when available
  useEffect(() => {
    if (initialContent == null) return
    if (
      lastInitialContent.current?.processId === processId &&
      lastInitialContent.current?.content === initialContent
    ) {
      return
    }
    lastInitialContent.current = { processId, content: initialContent }
    if (terminalInstance.current) {
      terminalInstance.current.write(initialContent)
      terminalInstance.current.scrollToBottom()
    } else {
      pendingOutput.current.push(initialContent)
    }
  }, [initialContent, processId])

  // Subscribe to process output
  useEffect(() => {
    if (!processId) return
    const cleanup = window.electronAPI.onProcessOutput((output) => {
      if (output.id === processId) {
        if (terminalInstance.current) {
          terminalInstance.current.write(output.data)
        } else {
          // Buffer output until terminal is ready
          pendingOutput.current.push(output.data)
        }
      }
    })

    return cleanup
  }, [processId])

  // Subscribe to process exit
  useEffect(() => {
    if (!processId) return
    const cleanup = window.electronAPI.onProcessExit((data) => {
      if (data.id === processId) {
        const exitMessage = data.code !== null
          ? `\r\n\x1b[33m[Process exited with code ${data.code}]\x1b[0m\r\n`
          : `\r\n\x1b[33m[Process terminated by signal ${data.signal}]\x1b[0m\r\n`
        if (terminalInstance.current) {
          terminalInstance.current.write(exitMessage)
        } else {
          pendingOutput.current.push(exitMessage)
        }
      }
    })

    return cleanup
  }, [processId])

  // Subscribe to process errors
  useEffect(() => {
    if (!processId) return
    const cleanup = window.electronAPI.onProcessError((data) => {
      if (data.id === processId) {
        const errorMessage = `\r\n\x1b[31m[Error: ${data.error}]\x1b[0m\r\n`
        if (terminalInstance.current) {
          terminalInstance.current.write(errorMessage)
        } else {
          pendingOutput.current.push(errorMessage)
        }
      }
    })

    return cleanup
  }, [processId])

  return (
    <div
      ref={terminalRef}
      className="w-full h-full min-h-0 bg-surface rounded-b-lg overflow-hidden terminal-readonly"
    />
  )
}
