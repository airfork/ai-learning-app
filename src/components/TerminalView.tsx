import { useEffect, useRef, useState } from 'react'
import { Terminal } from 'xterm'
import { FitAddon } from '@xterm/addon-fit'
import 'xterm/css/xterm.css'

interface TerminalViewProps {
  processId: string
}

export default function TerminalView({ processId }: TerminalViewProps) {
  const terminalRef = useRef<HTMLDivElement>(null)
  const terminalInstance = useRef<Terminal | null>(null)
  const fitAddon = useRef<FitAddon | null>(null)
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    if (!terminalRef.current || initialized) return

    // Create terminal with dark theme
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
      cursorBlink: true,
      convertEol: true,
      scrollback: 5000
    })

    const fit = new FitAddon()
    terminal.loadAddon(fit)

    terminal.open(terminalRef.current)
    fit.fit()

    terminalInstance.current = terminal
    fitAddon.current = fit
    setInitialized(true)

    // Handle window resize
    const handleResize = () => {
      if (fitAddon.current) {
        fitAddon.current.fit()
      }
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      terminal.dispose()
      terminalInstance.current = null
      fitAddon.current = null
    }
  }, [initialized])

  // Subscribe to process output
  useEffect(() => {
    if (!terminalInstance.current) return

    const cleanup = window.electronAPI.onProcessOutput((output) => {
      if (output.id === processId && terminalInstance.current) {
        terminalInstance.current.write(output.data)
      }
    })

    return cleanup
  }, [processId, initialized])

  // Subscribe to process exit
  useEffect(() => {
    if (!terminalInstance.current) return

    const cleanup = window.electronAPI.onProcessExit((data) => {
      if (data.id === processId && terminalInstance.current) {
        const exitMessage = data.code !== null
          ? `\r\n\x1b[33m[Process exited with code ${data.code}]\x1b[0m\r\n`
          : `\r\n\x1b[33m[Process terminated by signal ${data.signal}]\x1b[0m\r\n`
        terminalInstance.current.write(exitMessage)
      }
    })

    return cleanup
  }, [processId, initialized])

  // Subscribe to process errors
  useEffect(() => {
    if (!terminalInstance.current) return

    const cleanup = window.electronAPI.onProcessError((data) => {
      if (data.id === processId && terminalInstance.current) {
        terminalInstance.current.write(`\r\n\x1b[31m[Error: ${data.error}]\x1b[0m\r\n`)
      }
    })

    return cleanup
  }, [processId, initialized])

  return (
    <div
      ref={terminalRef}
      className="w-full h-full min-h-[300px] bg-surface rounded-lg overflow-hidden"
    />
  )
}
