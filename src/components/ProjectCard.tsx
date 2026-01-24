import { useNavigate } from 'react-router-dom'
import type { Project } from '../types/database'

interface ProjectCardProps {
  project: Project
}

export default function ProjectCard({ project }: ProjectCardProps) {
  const navigate = useNavigate()

  const statusColors = {
    complete: 'bg-green-500/20 text-green-400',
    generating: 'bg-blue-500/20 text-blue-400',
    error: 'bg-red-500/20 text-red-400',
    needs_review: 'bg-yellow-500/20 text-yellow-400',
    pending: 'bg-gray-500/20 text-gray-400'
  }

  const languageColors = [
    'bg-blue-500/20 text-blue-300',
    'bg-purple-500/20 text-purple-300',
    'bg-green-500/20 text-green-300',
    'bg-yellow-500/20 text-yellow-300',
    'bg-pink-500/20 text-pink-300'
  ]

  const renderStars = (complexity: number | null) => {
    if (!complexity) return null
    const filled = Math.round(complexity)
    return (
      <div className="flex gap-0.5 text-yellow-400">
        {[1, 2, 3, 4, 5].map(i => (
          <span key={i}>{i <= filled ? '★' : '☆'}</span>
        ))}
      </div>
    )
  }

  const truncate = (text: string | null, maxLength: number) => {
    if (!text) return null
    if (text.length <= maxLength) return text
    return text.slice(0, maxLength) + '...'
  }

  return (
    <div
      onClick={() => navigate(`/projects/${project.id}`)}
      className="bg-surface-light rounded-lg p-4 hover:bg-surface-lighter cursor-pointer transition-colors"
    >
      <h3 className="text-lg font-semibold mb-2 text-white">{project.name}</h3>

      <div className="flex flex-wrap gap-2 mb-3">
        {[...project.languages, ...project.frameworks].map((tag, idx) => (
          <span
            key={tag}
            className={`px-2 py-1 rounded text-xs font-medium ${
              languageColors[idx % languageColors.length]
            }`}
          >
            {tag}
          </span>
        ))}
      </div>

      {project.summary && (
        <p className="text-gray-400 text-sm mb-3">{truncate(project.summary, 120)}</p>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {renderStars(project.complexity)}
          <span className={`px-2 py-1 rounded text-xs font-medium ${statusColors[project.status]}`}>
            {project.status}
          </span>
        </div>
      </div>
    </div>
  )
}
