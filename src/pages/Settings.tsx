import { useState, useEffect } from 'react'
import { useSettings } from '../hooks/useSettings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default function Settings() {
  const { settings, loading, saving, save } = useSettings()
  const [formData, setFormData] = useState({
    projectsDirectory: '',
    maxParallelGenerators: 3,
    maxIterationsPerTask: 5,
    qualityThreshold: 3.5,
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

  const handleNumericChange = (field: string, value: string, defaultValue: number) => {
    const parsed = parseInt(value, 10)
    const finalValue = isNaN(parsed) ? defaultValue : parsed
    setFormData(prev => ({ ...prev, [field]: finalValue }))
  }

  const handleFloatChange = (field: string, value: string, defaultValue: number, min: number, max: number) => {
    const parsed = parseFloat(value)
    if (isNaN(parsed)) {
      setFormData(prev => ({ ...prev, [field]: defaultValue }))
    } else {
      setFormData(prev => ({ ...prev, [field]: Math.min(max, Math.max(min, parsed)) }))
    }
  }

  const handleBrowseDirectory = async () => {
    const directory = await window.electronAPI.selectDirectory()
    if (directory) {
      setFormData(prev => ({ ...prev, projectsDirectory: directory }))
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <h2 className="text-2xl font-bold mb-4">Settings</h2>
        <p className="text-muted-foreground">Loading settings...</p>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-4xl">
      <h2 className="text-2xl font-bold mb-6">Settings</h2>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Project Directory</CardTitle>
            <CardDescription>
              The directory where your AI learning projects are stored
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3">
              <div className="flex-1 space-y-2">
                <Label htmlFor="projectsDirectory">Directory Path</Label>
                <Input
                  id="projectsDirectory"
                  value={formData.projectsDirectory}
                  onChange={(e) => handleChange('projectsDirectory', e.target.value)}
                  placeholder="/path/to/projects"
                />
              </div>
              <div className="flex items-end">
                <Button type="button" variant="secondary" onClick={handleBrowseDirectory}>
                  Browse
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Generation Settings</CardTitle>
            <CardDescription>
              Configure how AI projects are generated
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="maxParallelGenerators">Max Parallel Generators</Label>
                <Input
                  id="maxParallelGenerators"
                  type="number"
                  value={formData.maxParallelGenerators}
                  onChange={(e) => handleNumericChange('maxParallelGenerators', e.target.value, 3)}
                  min={1}
                  max={10}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxIterationsPerTask">Max Iterations Per Task</Label>
                <Input
                  id="maxIterationsPerTask"
                  type="number"
                  value={formData.maxIterationsPerTask}
                  onChange={(e) => handleNumericChange('maxIterationsPerTask', e.target.value, 5)}
                  min={1}
                  max={20}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="qualityThreshold">Quality Threshold (1-5)</Label>
                <Input
                  id="qualityThreshold"
                  type="number"
                  step={0.5}
                  value={formData.qualityThreshold}
                  onChange={(e) => handleFloatChange('qualityThreshold', e.target.value, 3.5, 1, 5)}
                  min={1}
                  max={5}
                />
                <p className="text-xs text-muted-foreground">Minimum quality score (1=lowest, 5=highest)</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxTasksPerProject">Max Tasks Per Project</Label>
                <Input
                  id="maxTasksPerProject"
                  type="number"
                  value={formData.maxTasksPerProject}
                  onChange={(e) => handleNumericChange('maxTasksPerProject', e.target.value, 50)}
                  min={1}
                  max={100}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>RAG & Indexing</CardTitle>
            <CardDescription>
              Configure how projects are indexed for search
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="embeddingStrategy">Embedding Strategy</Label>
                <Select
                  value={formData.embeddingStrategy}
                  onValueChange={(value) => handleChange('embeddingStrategy', value)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select strategy" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="local">Local</SelectItem>
                    <SelectItem value="codex">Codex</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="refreshIntervalMinutes">Refresh Interval (minutes)</Label>
                <Input
                  id="refreshIntervalMinutes"
                  type="number"
                  value={formData.refreshIntervalMinutes}
                  onChange={(e) => handleNumericChange('refreshIntervalMinutes', e.target.value, 60)}
                  min={1}
                  max={1440}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </div>
  )
}
