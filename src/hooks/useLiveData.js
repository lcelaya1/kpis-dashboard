import { useState, useEffect, useCallback } from 'react'
import { getSnapshot, upsertSnapshot, getCompany } from '../lib/db'
import { fetchCompanyLiveData } from '../lib/sheets'

const CACHE_TTL = 30 * 60 * 1000 // 30 minutes

function toDate(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function useLiveData(company) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [configChanged, setConfigChanged] = useState(false)

  const fetch = useCallback(async (force = false) => {
    if (!company) return
    setLoading(true)
    setError(null)

    try {
      const freshCompany = await getCompany(company.id)
      const activeCompany = freshCompany || company

      if (!force) {
        const cached = await getSnapshot(company.id, 'live_cache')
        if (cached) {
          const cachedAt = toDate(cached.created_at)
          const configUpdatedAt = toDate(activeCompany.updated_at)
          const configIsNewer = cachedAt && configUpdatedAt && configUpdatedAt.getTime() > cachedAt.getTime()

          if (cachedAt && Date.now() - cachedAt.getTime() < CACHE_TTL) {
            setData({ company: cached.company_kpis, laners: cached.laners_kpis, bajaLaners: cached.baja_laners_kpis || [] })
            setLastUpdated(cachedAt)
            setConfigChanged(Boolean(configIsNewer))
            setLoading(false)
            return
          }
        }
      }

      const result = await fetchCompanyLiveData(activeCompany)
      if (result) {
        setData(result)
        setLastUpdated(new Date())
        setConfigChanged(false)
        await upsertSnapshot(activeCompany.id, 'live_cache', result.company, result.laners, activeCompany.data_mode, result.bajaLaners || [])
      }
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }, [company])

  useEffect(() => { fetch() }, [fetch])

  return { data, loading, error, lastUpdated, configChanged, refresh: () => fetch(true) }
}

export function useSnapshot(companyId, snapshotLabel) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  function load() {
    if (!companyId || !snapshotLabel) return
    setLoading(true)
    getSnapshot(companyId, snapshotLabel).then((d) => {
      setData(d)
      setLoading(false)
    })
  }

  useEffect(() => { load() }, [companyId, snapshotLabel])

  return { data, loading, reload: load }
}
