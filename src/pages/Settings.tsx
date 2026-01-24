import { useState, useEffect } from 'react'
import { useSettings } from '../hooks/useSettings'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Select from '../components/ui/Select'

export default function Settings() {
  const { settings, loading, saving, save } = useSettings()
  const [formData, setFormData] = useState({
    projectsDirectory: '',
    maxParallelGenerators: 3,
    maxIterationsPerTask: 5,
    qualityThreshold: 0.8,
    maxTasksPerProject: 50,
    embeddingStrategy: 'local' as 'local' | 'codex' | 'hybrid',
    refreshIntervalMinutes: 60
  })

  useEffect(() => {
    if (settings) {
      setFormData(settings)
    }
  }, [settings])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await save(formData)
  }

  const handleChange = (field: string, value: string | number) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  const handleBrowseDirectory = async () => {
    const directory = await window.electronAPI.selectDirectory()
    if (directory) {
      setFormData(prev => ({ ...prev, projectsDirectory: directory }))
    }
  }

  if (loading) {
    return (
      <div>
        <h2 className="text-2xl font-bold mb-4">Settings</h2>
        <p className="text-gray-400">Loading settings...</p>
      </div>
    )
  }

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Settings</h2>

      <form onSubmit={handleSubmit} className="space-y-8 max-w-2xl">
        <section>
          <h3 className="text-lg font-semibold mb-4">Project Directory</h3>
          <div className="flex gap-2">
            <div className="flex-1">
              <Input
                label="Projects Directory"
                value={formData.projectsDirectory}
                onChange={(e) => handleChange('projectsDirectory', e.target.value)}
                placeholder="/path/to/projects"
              />
            </div>
            <div className="flex items-end">
              <Button type="button" onClick={handleBrowseDirectory}>
                Browse
              </Button>
            </div>
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold mb-4">Generation Settings</h3>
          <div className="space-y-4">
            <Input
              label="Max Parallel Generators"
              type="number"
              value={formData.maxParallelGenerators}
              onChange={(e) => handleChange('maxParallelGenerators', parseInt(e.target.value))}
              min="1"
              max="10"
            />
            <Input
              label="Max Iterations Per Task"
              type="number"
              value={formData.maxIterationsPerTask}
              onChange={(e) => handleChange('maxIterationsPerTask', parseInt(e.target.value))}
              min="1"
              max="20"
            />
            <Input
              label="Quality Threshold"
              type="number"
              step="0.1"
              value={formData.qualityThreshold}
              onChange={(e) => handleChange('qualityThreshold', parseFloat(e.target.value))}
              min="0"
              max="1"
            />
            <Input
              label="Max Tasks Per Project"
              type="number"
              value={formData.maxTasksPerProject}
              onChange={(e) => handleChange('maxTasksPerProject', parseInt(e.target.value))}
              min="1"
              max="100"
            />
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold mb-4">RAG & Indexing</h3>
          <div className="space-y-4">
            <Select
              label="Embedding Strategy"
              value={formData.embeddingStrategy}
              onChange={(e) => handleChange('embeddingStrategy', e.target.value)}
              options={[
                { value: 'local', label: 'Local' },
                { value: 'codex', label: 'Codex' },
                { value: 'hybrid', label: 'Hybrid' }
              ]}
            />
            <Input
              label="Refresh Interval (minutes)"
              type="number"
              value={formData.refreshIntervalMinutes}
              onChange={(e) => handleChange('refreshIntervalMinutes', parseInt(e.target.value))}
              min="1"
              max="1440"
            />
          </div>
        </section>

        <div className="pt-4">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </div>
  )
}
