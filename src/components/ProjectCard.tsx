import { useNavigate } from 'react-router-dom'
import type { Project } from '../types/database'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Star, Trash2, AlertTriangle } from 'lucide-react'

interface ProjectCardProps {
  project: Project
  onDelete?: (project: Project) => void
}

export default function ProjectCard({ project, onDelete }: ProjectCardProps) {
  const navigate = useNavigate()

  const statusVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    complete: 'default',
    generating: 'secondary',
    error: 'destructive',
    needs_review: 'outline',
    pending: 'secondary'
  }

  const renderStars = (complexity: number | null) => {
    if (!complexity) return null
    const filled = Math.round(complexity)
    return (
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map(i => (
          <Star
            key={i}
            className={`size-3.5 ${i <= filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'}`}
          />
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
    <Card
      onClick={() => navigate(`/projects/${project.id}`)}
      className="cursor-pointer hover:bg-card/80 transition-colors"
    >
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base">{project.name}</CardTitle>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant={statusVariants[project.status] || 'secondary'}>
              {project.status.replace('_', ' ')}
            </Badge>
            {onDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(project)
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>
        {project.summary && (
          <CardDescription>{truncate(project.summary, 120)}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="pt-0">
        <div className="flex flex-wrap gap-1.5 mb-3">
          {project.languages.map(lang => (
            <Badge key={lang} variant="outline" className="text-xs">
              {lang}
            </Badge>
          ))}
          {project.frameworks.map(fw => (
            <Badge key={fw} variant="secondary" className="text-xs">
              {fw}
            </Badge>
          ))}
          {project.verificationStatus === 'failed' && (
            <Badge variant="outline" className="text-yellow-500 border-yellow-500/50 text-xs gap-1">
              <AlertTriangle className="size-3" />
              May not run
            </Badge>
          )}
        </div>

        <div className="flex items-center justify-between">
          {renderStars(project.complexity)}
          {project.hasTests && (
            <Badge variant="outline" className="text-xs text-green-400 border-green-400/30">
              Has Tests
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
