import { useState, useEffect } from 'react'
import type { FileNode } from '../types/electron'
import { cn } from '@/lib/utils'
import { ChevronRight, ChevronDown, Folder } from 'lucide-react'
import { FileIcon } from '@/lib/file-icons'

interface FileTreeProps {
  projectPath: string
  onFileSelect: (filePath: string) => void
  selectedFile: string | null
}

interface FileTreeNodeProps {
  node: FileNode
  depth: number
  onFileSelect: (filePath: string) => void
  selectedFile: string | null
  defaultExpanded: boolean
}

function FileTreeNode({ node, depth, onFileSelect, selectedFile, defaultExpanded }: FileTreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)

  if (node.type === 'file') {
    return (
      <button
        onClick={() => onFileSelect(node.path)}
        className={cn(
          'w-full text-left px-2 py-1 rounded-md transition-colors flex items-center gap-2 cursor-pointer',
          selectedFile === node.path
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
        )}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <FileIcon filename={node.name} />
        <span className="text-sm truncate">{node.name}</span>
      </button>
    )
  }

  return (
    <div>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full text-left px-2 py-1 rounded-md transition-colors flex items-center gap-2 text-foreground hover:bg-accent cursor-pointer"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        {isExpanded ? (
          <ChevronDown className="size-3.5 shrink-0" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" />
        )}
        <Folder className="size-3.5 shrink-0 text-primary" />
        <span className="text-sm truncate">{node.name}</span>
      </button>
      {isExpanded && node.children && (
        <div>
          {node.children.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              onFileSelect={onFileSelect}
              selectedFile={selectedFile}
              defaultExpanded={depth < 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function FileTree({ projectPath, onFileSelect, selectedFile }: FileTreeProps) {
  const [fileTree, setFileTree] = useState<FileNode[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadFileTree()
  }, [projectPath])

  async function loadFileTree() {
    setLoading(true)
    try {
      const tree = await window.electronAPI.getFileTree(projectPath)
      setFileTree(tree)
    } catch (error) {
      console.error('Failed to load file tree:', error)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <div className="text-muted-foreground p-4 text-sm">Loading files...</div>
  }

  if (fileTree.length === 0) {
    return <div className="text-muted-foreground p-4 text-sm">No files found</div>
  }

  return (
    <div className="overflow-auto h-full">
      {fileTree.map((node) => (
        <FileTreeNode
          key={node.path}
          node={node}
          depth={0}
          onFileSelect={onFileSelect}
          selectedFile={selectedFile}
          defaultExpanded={true}
        />
      ))}
    </div>
  )
}
