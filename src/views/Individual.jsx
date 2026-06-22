import { useState, useEffect } from 'react'
import { ChevronUp, ChevronDown } from 'lucide-react'
import { getSnapshot, upsertSnapshot } from '../lib/db'
import { useCompanies } from '../hooks/useCompanies'
import { fetchCompanyLiveData } from '../lib/sheets'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, formatValue, pctColor, ACTIVE_COHORT_YEAR } from '../lib/constants'

const LABS = ['Todas', 'Barcelona', 'Madrid', 'Málaga']

async function loadAllData(companies) {
  const results = {}
  await Promise.allSettled(
    companies.map(async (c) => {
      try {
        const cached = await getSnapshot(c.id, 'live_cache')
        if (cached) {
          const cachedAt = cached.created_at?.toDate?.() ?? new Date(cached.created_at)
          if (Date.now() - cachedAt.getTime() < 30 * 60 * 1000) {
            results[c.id] = { company: cached.company_kpis, laners: cached.laners_kpis }
            return
          }
        }
        const live = await fetchCompanyLiveData(c)
        if (live) {
          results[c.id] = { company: live.company, laners: live.laners }
          await upsertSnapshot(c.id, 'live_cache', live.company, live.laners, c.data_mode)
        }
      } catch { }
    })
  )
  return results
}

export default function Individual() {
  const { companies, loading: companiesLoading } = useCompanies()
  const [lab, setLab] = useState('Todas')
  const [year, setYear] = useState('Todos')
  const [status, setStatus] = useState('Todos')
  const [kpiMap, setKpiMap] = useState({})
  const [dataLoading, setDataLoading] = useState(false)
  const [sortKey, setSortKey] = useState('name')
  const [sortDir, setSortDir] = useState('asc')

  const years = ['Todos', ...new Set(companies.map(c => c.cohort_year || ACTIVE_COHORT_YEAR))]

  const filtered = companies.filter((c) => {
    const matchesLab = lab === 'Todas' || c.lab === lab
    const matchesYear = year === 'Todos' || (c.cohort_year || ACTIVE_COHORT_YEAR) === year
    return matchesLab && matchesYear
  })

  useEffect(() => {
    if (!companies.length) return
    setDataLoading(true)
    loadAllData(companies).then(setKpiMap).finally(() => setDataLoading(false))
  }, [companies])

  // Flatten all laners from filtered companies, keeping cohort year
  const allLaners = filtered.flatMap((c) => {
    const data = kpiMap[c.id]
    if (!data?.laners) return []
    const excluded = new Set((c.excluded_laners || []).map(n => n.toLowerCase()))
    return data.laners
      .filter(l => !excluded.has(l.name?.toLowerCase()) && !l.isBaja)
      .map(l => ({ ...l, companyName: c.name, lab: c.lab, cohortYear: c.cohort_year || ACTIVE_COHORT_YEAR }))
  })

  function toggleSort(k) {
    if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(k); setSortDir('desc') }
  }

  const statusFiltered = allLaners.filter(l => {
    if (status === 'Todos') return true
    const allDone = KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)
    return status === 'Completados' ? allDone : !allDone
  })

  const sorted = [...statusFiltered].sort((a, b) => {
    const isStr = sortKey === 'name' || sortKey === 'company'
    const av = sortKey === 'name' ? a.name : sortKey === 'company' ? a.companyName : (a[sortKey]?.pct ?? -1)
    const bv = sortKey === 'name' ? b.name : sortKey === 'company' ? b.companyName : (b[sortKey]?.pct ?? -1)
    if (isStr) {
      const cmp = av.localeCompare(bv, 'es', { sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    }
    if (av < bv) return sortDir === 'asc' ? -1 : 1
    if (av > bv) return sortDir === 'asc' ? 1 : -1
    return 0
  })

  const SortIcon = ({ k }) => {
    if (sortKey !== k) return null
    return sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />
  }

  const selectStyle = {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '0.5rem',
    color: 'var(--text)',
    padding: '0.375rem 2rem 0.375rem 0.75rem',
    fontSize: '0.875rem',
    appearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%235C5C54' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 0.6rem center',
    cursor: 'pointer',
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative">
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Año</label>
          <select value={year} onChange={e => setYear(e.target.value)} style={selectStyle}>
            {years.map(y => <option key={y}>{y}</option>)}
          </select>
        </div>
        <div className="relative">
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Lab</label>
          <select value={lab} onChange={e => setLab(e.target.value)} style={selectStyle}>
            {LABS.map(l => <option key={l}>{l}</option>)}
          </select>
        </div>
        <div className="relative">
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Estado</label>
          <select value={status} onChange={e => setStatus(e.target.value)} style={selectStyle}>
            <option>Todos</option>
            <option>Completados</option>
            <option>Pendientes</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {companiesLoading || dataLoading ? (
        <p style={{ color: 'var(--text-muted)' }} className="text-sm">Cargando...</p>
      ) : (() => {
        // Group sorted laners by cohort year
        const groups = []
        const seen = {}
        for (const laner of sorted) {
          const yr = laner.cohortYear
          if (!seen[yr]) { seen[yr] = []; groups.push({ year: yr, laners: seen[yr] }) }
          seen[yr].push(laner)
        }

        const thead = (
          <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
            <tr>
              <th className="text-left px-5 py-3 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}
                onClick={() => toggleSort('name')}>
                <span className="flex items-center gap-1">LEINNer <SortIcon k="name" /></span>
              </th>
              <th className="text-left px-4 py-3 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}
                onClick={() => toggleSort('company')}>
                <span className="flex items-center gap-1">Empresa <SortIcon k="company" /></span>
              </th>
              {KPI_KEYS.map((k) => (
                <th key={k} colSpan={2} className="text-left px-4 py-3 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}
                  onClick={() => toggleSort(k)}>
                  <span className="flex items-center gap-1">{KPI_LABELS[k]} <SortIcon k={k} /></span>
                </th>
              ))}
            </tr>
          </thead>
        )

        if (sorted.length === 0) return (
          <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)' }}>
            <table className="w-full text-sm table-auto">
              {thead}
              <tbody style={{ background: 'var(--surface)' }}>
                <tr><td colSpan={2 + KPI_KEYS.length * 2} className="px-5 py-8 text-center" style={{ color: 'var(--text-muted)' }}>No hay datos disponibles</td></tr>
              </tbody>
            </table>
          </div>
        )

        return (
          <div className="space-y-6">
            {groups.map(({ year: yr, laners: groupLaners }) => (
              <div key={yr}>
                <p className="text-sm font-medium mb-3" style={{ color: 'var(--text-secondary)' }}>
                  {yr} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({groupLaners.length}{status !== 'Todos' ? ` de ${allLaners.filter(l => l.cohortYear === yr).length}` : ''})</span>
                </p>
                <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)' }}>
                  <table className="w-full text-sm table-auto">
                    {thead}
                    <tbody style={{ background: 'var(--surface)' }}>
                      {groupLaners.map((laner, i) => {
                        const allDone = KPI_KEYS.every(k => (laner[k]?.pct ?? 0) >= 100)
                        return (
                          <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)', background: allDone ? '#F0FDF4' : 'var(--surface)' }}>
                            <td className="px-5 py-3 font-medium" style={{ color: 'var(--text)', width: 230, minWidth: 230, maxWidth: 230 }}>
                              <div className="truncate" title={laner.name}>
                                {allDone && <span style={{ color: '#16a34a', marginRight: 6 }}>✓</span>}
                                {laner.name}
                              </div>
                            </td>
                            <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>{laner.companyName}</td>
                            {KPI_KEYS.map((k) => {
                              const kpi = laner[k]
                              if (!kpi) return (
                                <>
                                  <td key={k + 'v'} className="px-3 py-3 w-px" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td key={k + 'p'} className="pl-2 pr-6 py-3" style={{ color: 'var(--text-muted)' }}>—</td>
                                </>
                              )
                              return (
                                <>
                                  <td key={k + 'v'} className="px-3 py-3 w-px text-left whitespace-nowrap" style={{ color: 'var(--text)' }}>
                                    {formatValue(kpi.value, KPI_FORMAT[k])}
                                  </td>
                                  <td key={k + 'p'} className="pl-2 pr-6 py-3 text-left whitespace-nowrap">
                                    <span className={`text-xs font-medium tabular-nums ${pctColor(kpi.pct)}`}>{kpi.pct}%</span>
                                  </td>
                                </>
                              )
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )
      })()}
    </div>
  )
}
