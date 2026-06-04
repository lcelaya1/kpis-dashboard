import { useState, useEffect } from 'react'
import { getCompanies, getCompany } from '../lib/db'

export function useCompanies() {
  const [companies, setCompanies] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  async function load() {
    setLoading(true)
    try {
      const data = await getCompanies()
      setCompanies(data)
    } catch (e) {
      console.error('Firestore error:', e)
      setError(e.code === 'unavailable' || e.message.includes('timeout')
        ? 'Firestore no disponible. ¿Está la base de datos creada en Firebase Console?'
        : e.message)
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])
  return { companies, loading, error, reload: load }
}

export function useCompany(id) {
  const [company, setCompany] = useState(null)
  const [loading, setLoading] = useState(true)

  async function load() {
    if (!id) return
    const data = await getCompany(id)
    setCompany(data)
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  return { company, loading, reload: load }
}
