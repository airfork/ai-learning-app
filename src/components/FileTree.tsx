import { useState, useEffect } from 'react'
import type { FileNode } from '../types/electron'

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
        className={`w-full text-left px-2 py-1 hover:bg-gray-700 rounded transition-colors ${
          selectedFile === node.path ? 'bg-blue-600 text-white' : 'text-gray-300'
        }`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <span className="text-sm">{node.name}</span>
      </button>
    )
  }

  return (
    <div>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full text-left px-2 py-1 hover:bg-gray-700 rounded transition-colors text-gray-300"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <span className="text-sm">
          {isExpanded ? '▼' : '▶'} {node.name}
        </span>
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
    return <div className="text-gray-400 p-4">Loading files...</div>
  }

  if (fileTree.length === 0) {
    return <div className="text-gray-400 p-4">No files found</div>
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
