import { useState, useMemo } from 'react'
import { useProjects } from '../hooks/useProjects'
import { useSettings } from '../hooks/useSettings'
import ProjectCard from '../components/ProjectCard'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'

export default function Projects() {
  const { projects, loading, reload } = useProjects()
  const { settings } = useSettings()
  const [syncing, setSyncing] = useState(false)
  const [languageFilter, setLanguageFilter] = useState('all')
  const [frameworkFilter, setFrameworkFilter] = useState('all')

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

  if (loading) {
    return (
      <div>
        <h2 className="text-2xl font-bold mb-4">Projects</h2>
        <p className="text-gray-400">Loading projects...</p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Projects</h2>
        <Button onClick={handleSync} disabled={syncing}>
          {syncing ? 'Syncing...' : 'Sync Projects'}
        </Button>
      </div>

      <div className="flex gap-4 mb-6">
        <div className="w-48">
          <Select
            label="Language"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Languages' },
              ...allLanguages.map(lang => ({ value: lang, label: lang }))
            ]}
          />
        </div>
        <div className="w-48">
          <Select
            label="Framework"
            value={frameworkFilter}
            onChange={(e) => setFrameworkFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Frameworks' },
              ...allFrameworks.map(fw => ({ value: fw, label: fw }))
            ]}
          />
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 text-lg mb-4">
            {projects.length === 0
              ? 'No projects found. Click "Sync Projects" to scan your projects directory.'
              : 'No projects match the selected filters.'}
          </p>
          {projects.length === 0 && !settings?.projectsDirectory && (
            <p className="text-gray-500 text-sm">
              Set your projects directory in Settings first.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map(project => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  )
}
