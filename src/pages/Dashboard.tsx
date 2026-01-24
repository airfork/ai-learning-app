import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BookOpen, FolderOpen, CheckCircle, Clock, Brain } from 'lucide-react'
import type { Project } from '../types/database'
import type { LearningProgress, ProgressStats } from '../types/electron'

interface RecentProject {
  project: Project
  progress: LearningProgress
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState<Project[]>([])
  const [stats, setStats] = useState<ProgressStats | null>(null)
  const [recentlyViewed, setRecentlyViewed] = useState<RecentProject[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function loadData() {
      try {
        const [projectList, progressStats, recent] = await Promise.all([
          window.electronAPI.getProjects(),
          window.electronAPI.getProgressStats(),
          window.electronAPI.getRecentlyViewed(5)
        ])

        setProjects(projectList)
        setStats(progressStats)

        // Match recent progress with projects
        const recentWithProjects: RecentProject[] = []
        for (const progress of recent) {
          const project = projectList.find(p => p.id === progress.projectId)
          if (project) {
            recentWithProjects.push({ project, progress })
          }
        }
        setRecentlyViewed(recentWithProjects)
      } catch (error) {
        console.error('Failed to load dashboard data:', error)
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [])

  function formatTimeSpent(seconds: number): string {
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    const remainingMins = minutes % 60
    return `${hours}h ${remainingMins}m`
  }

  function formatDate(dateStr: string): string {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMins / 60)
    const diffDays = Math.floor(diffHours / 24)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString()
  }

  const statCards = [
    {
      label: 'Total Projects',
      value: projects.length.toString(),
      icon: FolderOpen,
      description: 'Projects in your library'
    },
    {
      label: 'Completed',
      value: stats?.completedLessons.toString() || '0',
      icon: CheckCircle,
      description: 'Lessons you\'ve finished'
    },
    {
      label: 'Time Spent',
      value: stats ? formatTimeSpent(stats.totalTimeSpent) : '0m',
      icon: Clock,
      description: 'Total learning time'
    },
    {
      label: 'Concepts Learned',
      value: stats?.totalConcepts.length.toString() || '0',
      icon: Brain,
      description: 'Unique concepts explored'
    },
  ]

  if (loading) {
    return (
      <div className="p-6 text-muted-foreground">Loading dashboard...</div>
    )
  }

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold mb-6">Dashboard</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {statCards.map(({ label, value, icon: Icon, description }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {label}
              </CardTitle>
              <Icon className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{value}</div>
              <p className="text-xs text-muted-foreground">{description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Your latest learning activity</CardDescription>
          </CardHeader>
          <CardContent>
            {recentlyViewed.length > 0 ? (
              <div className="space-y-3">
                {recentlyViewed.map(({ project, progress }) => (
                  <button
                    key={project.id}
                    onClick={() => navigate(`/projects/${project.id}`)}
                    className="w-full flex items-center justify-between p-2 rounded hover:bg-muted transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      {progress.lessonCompleted ? (
                        <CheckCircle className="size-4 text-green-500" />
                      ) : (
                        <BookOpen className="size-4 text-muted-foreground" />
                      )}
                      <div>
                        <p className="font-medium text-sm">{project.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatTimeSpent(progress.timeSpent)} spent
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {progress.viewedAt && formatDate(progress.viewedAt)}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                No recent activity. Start by exploring a project.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Learning Concepts</CardTitle>
            <CardDescription>Topics you've been exposed to</CardDescription>
          </CardHeader>
          <CardContent>
            {stats && stats.totalConcepts.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {stats.totalConcepts.slice(0, 20).map((concept) => (
                  <span
                    key={concept}
                    className="px-2 py-1 bg-muted rounded-md text-xs"
                  >
                    {concept}
                  </span>
                ))}
                {stats.totalConcepts.length > 20 && (
                  <span className="px-2 py-1 text-muted-foreground text-xs">
                    +{stats.totalConcepts.length - 20} more
                  </span>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                Complete some projects to track the concepts you're learning.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
