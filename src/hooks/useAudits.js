import { useState, useEffect } from 'react'
import { getAudits, getAllAudits, upsertAudit } from '../lib/db'

export function useAudits(companyId) {
  const [audits, setAudits] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    const data = companyId ? await getAudits(companyId) : await getAllAudits()
    setAudits(data)
    setLoading(false)
  }

  useEffect(() => { load() }, [companyId])
  return { audits, loading, reload: load }
}

export { upsertAudit as updateAudit }
