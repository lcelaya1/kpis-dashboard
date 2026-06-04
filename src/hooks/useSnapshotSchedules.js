import { useEffect, useState } from 'react'
import { getSnapshotSchedules } from '../lib/db'
import { SNAPSHOT_LABELS } from '../lib/constants'

const DEFAULT_SCHEDULES = [
  { id: '31_mayo', key: '31_mayo', label: '31 Mayo', scheduled_for: new Date(2026, 4, 31, 0, 0, 0, 0) },
  { id: '4_junio', key: '4_junio', label: '4 Junio', scheduled_for: new Date(2026, 5, 4, 0, 0, 0, 0) },
  { id: '1_septiembre', key: '1_septiembre', label: '1 Septiembre', scheduled_for: new Date(2026, 8, 1, 0, 0, 0, 0) },
]

function normalizeSchedule(schedule) {
  const scheduledAt = schedule.scheduled_for?.toDate?.() ?? new Date(schedule.scheduled_for)
  return { ...schedule, scheduledAt }
}

export function useSnapshotSchedules() {
  const [schedules, setSchedules] = useState(DEFAULT_SCHEDULES.map(normalizeSchedule))
  const [loading, setLoading] = useState(true)

  async function reload() {
    setLoading(true)
    const docs = await getSnapshotSchedules()
    if (docs.length === 0) {
      setSchedules(DEFAULT_SCHEDULES.map(normalizeSchedule))
    } else {
      setSchedules(docs.map(normalizeSchedule))
    }
    setLoading(false)
  }

  useEffect(() => { reload() }, [])

  const scheduleMap = Object.fromEntries(schedules.map(s => [s.key, s]))
  const snapshotTabs = schedules.map(s => ({ key: s.key, label: s.label }))
  const knownLabels = new Set(snapshotTabs.map(s => s.key))
  const labelsWithFallback = [
    ...snapshotTabs,
    ...SNAPSHOT_LABELS.filter(s => !knownLabels.has(s.key)),
  ]

  return { schedules, scheduleMap, snapshotTabs: labelsWithFallback, loading, reload }
}
