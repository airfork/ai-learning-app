import { useState, useEffect, useCallback } from 'react'
import type { Settings } from '../types/database'

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await window.electronAPI.getSettings()
      setSettings(data)
    } finally {
      setLoading(false)
    }
  }, [])

  const save = useCallback(async (updates: Partial<Settings>) => {
    setSaving(true)
    try {
      const updated = await window.electronAPI.updateSettings(updates)
      setSettings(updated)
    } finally {
      setSaving(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { settings, loading, saving, save, reload: load }
}
