import { useState, useMemo } from 'react'
import { useProjects } from '../hooks/useProjects'
import { useSettings } from '../hooks/useSettings'
import ProjectCard from '../components/ProjectCard'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { RefreshCw, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Project } from '../types/database'

export default function Projects() {
  const { projects, loading, reload } = useProjects()
  const { settings } = useSettings()
  const [syncing, setSyncing] = useState(false)
  const [languageFilter, setLanguageFilter] = useState('all')
  const [frameworkFilter, setFrameworkFilter] = useState('all')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)
  const [deleteFiles, setDeleteFiles] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const allLanguages = useMemo(() => {
    const langs = new Set<string>()
    projects.forEach(p => p.languages.forEach(l => langs.add(l)))
    return Array.from(langs).sort()
  }, [projects])

  const allFrameworks = useMemo(() => {
    const frameworks = new Set<string>()
    projects.forEach(p => p.frameworks.forEach(f => frameworks.add(f)))
    return Array.from(frameworks).sort()
  }, [projects])

  const filteredProjects = useMemo(() => {
    return projects.filter(p => {
      if (languageFilter !== 'all' && !p.languages.includes(languageFilter)) {
        return false
      }
      if (frameworkFilter !== 'all' && !p.frameworks.includes(frameworkFilter)) {
        return false
      }
      return true
    })
  }, [projects, languageFilter, frameworkFilter])

  const handleSync = async () => {
    if (!settings?.projectsDirectory) {
      alert('Please set a projects directory in Settings first')
      return
    }

    setSyncing(true)
    try {
      const result = await window.electronAPI.syncProjects(settings.projectsDirectory)
      alert(`Sync complete! Added ${result.added.length} projects. Total: ${result.total}`)
      await reload()
    } catch (error) {
      alert(`Sync failed: ${error}`)
    } finally {
      setSyncing(false)
    }
  }

  function openDeleteDialog(project: Project) {
    setProjectToDelete(project)
    setDeleteFiles(false)
    setDeleteDialogOpen(true)
  }

  async function handleConfirmDelete() {
    if (!projectToDelete) return

    setDeleting(true)
    try {
      const result = await window.electronAPI.deleteProjectWithFiles(projectToDelete.id, deleteFiles)

      if (!result.success) {
        toast.error('Failed to delete project', {
          description: result.error || 'Unknown error'
        })
        return
      }

      if (deleteFiles && !result.filesDeleted) {
        toast.warning('Project removed but files were not deleted', {
          description: result.error || 'Files could not be deleted from disk',
          duration: 6000
        })
      } else if (deleteFiles && result.filesDeleted) {
        toast.success('Project and files deleted')
      } else {
        toast.success('Project removed from library')
      }

      setDeleteDialogOpen(false)
      setProjectToDelete(null)
      await reload()
    } catch (error) {
      console.error('Failed to delete project:', error)
      toast.error('Failed to delete project', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <h2 className="text-2xl font-bold mb-4">Projects</h2>
        <p className="text-muted-foreground">Loading projects...</p>
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Projects</h2>
        <Button onClick={handleSync} disabled={syncing}>
          <RefreshCw className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Syncing...' : 'Sync Projects'}
        </Button>
      </div>

      <div className="flex gap-4 mb-6">
        <Select value={languageFilter} onValueChange={setLanguageFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Languages" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Languages</SelectItem>
            {allLanguages.map(lang => (
              <SelectItem key={lang} value={lang}>{lang}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={frameworkFilter} onValueChange={setFrameworkFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Frameworks" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Frameworks</SelectItem>
            {allFrameworks.map(fw => (
              <SelectItem key={fw} value={fw}>{fw}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground text-lg mb-4">
            {projects.length === 0
              ? 'No projects found. Click "Sync Projects" to scan your projects directory.'
              : 'No projects match the selected filters.'}
          </p>
          {projects.length === 0 && !settings?.projectsDirectory && (
            <p className="text-muted-foreground/70 text-sm">
              Set your projects directory in Settings first.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map(project => (
            <ProjectCard
              key={project.id}
              project={project}
              onDelete={openDeleteDialog}
            />
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{projectToDelete?.name}"?
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="flex items-start space-x-2 p-3 bg-muted/50 rounded-md">
              <Checkbox
                id="delete-files"
                checked={deleteFiles}
                onCheckedChange={(checked) => setDeleteFiles(checked === true)}
              />
              <div className="grid gap-1.5 leading-none">
                <Label
                  htmlFor="delete-files"
                  className="text-sm font-medium cursor-pointer"
                >
                  Also delete project files from filesystem
                </Label>
                <p className="text-xs text-muted-foreground">
                  This will permanently delete all files at: {projectToDelete?.path}
                </p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleting}
            >
              {deleting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="size-4" />
                  Delete
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
