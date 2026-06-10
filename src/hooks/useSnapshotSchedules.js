import { useEffect, useState } from 'react'
import { getSnapshotSchedules } from '../lib/db'

function normalizeSchedule(schedule) {
  const scheduledAt = schedule.scheduled_for?.toDate?.() ?? new Date(schedule.scheduled_for)
  return { ...schedule, scheduledAt }
}

export function useSnapshotSchedules() {
  const [schedules, setSchedules] = useState([])
  const [loading, setLoading] = useState(true)

  async function reload() {
    setLoading(true)
    const docs = await getSnapshotSchedules()
    setSchedules(docs.map(normalizeSchedule))
    setLoading(false)
  }

  useEffect(() => { reload() }, [])

  const scheduleMap = Object.fromEntries(schedules.map(s => [s.key, s]))
  const snapshotTabs = schedules.map(s => ({ key: s.key, label: s.label }))

  return { schedules, scheduleMap, snapshotTabs, loading, reload }
}
