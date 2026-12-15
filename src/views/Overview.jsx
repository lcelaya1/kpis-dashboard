import { useState, useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import { getSnapshot, upsertSnapshot } from '../lib/db'
import { fetchAuditSheetData, latestAuditPeriod } from '../lib/auditSheet'
import { useCompanies } from '../hooks/useCompanies'
import { fetchCompanyLiveData } from '../lib/sheets'
import CompanyCard from '../components/CompanyCard'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, formatValue, pctBg, pctColor, AUDIT_TYPES, ACTIVE_COHORT_YEAR } from '../lib/constants'

const LABS = ['Todos los labs', 'Barcelona', 'Madrid', 'Málaga']

async function loadAllData(companies) {
  const results = {}
  await Promise.allSettled(
    companies.map(async (c) => {
      try {
        const cached = await getSnapshot(c.id, 'live_cache')
        if (cached) {
          const cachedAt = cached.created_at?.toDate?.() ?? new Date(cached.created_at)
          if (Date.now() - cachedAt.getTime() < 30 * 60 * 1000) {
            results[c.id] = { company: cached.company_kpis, laners: cached.laners_kpis, ts: cachedAt.toISOString() }
            return
          }
        }
        const live = await fetchCompanyLiveData(c)
        if (live) {
          results[c.id] = { ...live, ts: new Date().toISOString() }
          await upsertSnapshot(c.id, 'live_cache', live.company, live.laners, c.data_mode)
        }
      } catch { }
    })
  )
  return results
}

const GENERATION_TABS = [
  { key: 'Todos', label: 'Todos' },
  { key: '1º', label: '1º' },
  { key: '2º', label: '2º' },
  { key: '3º', label: '3º' },
  { key: '4º', label: '4º' },
  { key: 'Graduados', label: 'Graduados' },
]

export default function Overview() {
  const { companies, loading: companiesLoading, error } = useCompanies()
  const [lab, setLab] = useState('Todos los labs')
  const [generation, setGeneration] = useState('Todos')
  const [kpiMap, setKpiMap] = useState({})
  const [auditMap, setAuditMap] = useState({})
  const [dataLoading, setDataLoading] = useState(false)

  const filtered = companies.filter((c) => {
    const matchesLab = lab === 'Todos los labs' || c.lab === lab
    const cohortYear = c.cohort_year || ACTIVE_COHORT_YEAR
    const matchesGen = generation === 'Todos' || cohortYear === generation || (generation === 'Graduados' && c.graduado)
    return matchesLab && matchesGen
  })

  useEffect(() => {
    if (companies.length === 0) return
    setDataLoading(true)
    loadAllData(companies).then((m) => { setKpiMap(m); setDataLoading(false) })
    fetchAuditSheetData().then((sheetData) => {
      const SHEET_KEY = { financiera: 'finanzas', legal: 'legal', tecnologica: 'tech' }
      const m = {}
      for (const c of companies) {
        const key = c.name.trim().toLowerCase()
        const data = sheetData[key]
        const period = latestAuditPeriod(data)
        m[c.id] = ['financiera', 'legal', 'tecnologica'].map(type => ({
          audit_type: type,
          result: (period && data?.[SHEET_KEY[type]]?.[period]) || 'pendiente',
        }))
      }
      setAuditMap(m)
    })
  }, [companies])

  const aggregates = KPI_KEYS.map((k) => {
    let totalValue = 0, totalTarget = 0
    for (const c of filtered) {
      const kpi = kpiMap[c.id]?.company?.[k]
      if (kpi) { totalValue += kpi.value || 0; totalTarget += kpi.target || 0 }
    }
    const pct = totalTarget > 0 ? Math.round((totalValue / totalTarget) * 100) : 0
    return { key: k, value: totalValue, target: totalTarget, pct }
  })

  const noAptoCompanies = filtered.filter((c) =>
    AUDIT_TYPES.some((t) => (auditMap[c.id] || []).find((a) => a.audit_type === t && a.result === 'no_apto'))
  )

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Generation tabs */}
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl p-1 items-center" style={{ background: 'var(--surface-raised)', height: '44px' }}>
          {GENERATION_TABS.map(({ key, label }) => {
            const active = generation === key
            return (
              <button key={key} onClick={() => setGeneration(key)}
                className="px-5 py-2 rounded-lg text-sm transition-all"
                style={{
                  background: active ? 'var(--accent)' : 'transparent',
                  color: active ? '#132741' : 'var(--text-secondary)',
                  fontWeight: active ? 700 : 500,
                }}>
                {label}
              </button>
            )
          })}
        </div>
        <CustomSelect value={lab} onChange={setLab} options={LABS} width="150px" height="44px" />
      </div>

      {/* Aggregate KPI strip */}
      <div className="grid grid-cols-5 gap-3">
        {aggregates.map(({ key, value, target, pct }) => (
          <div key={key} className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <p className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{KPI_LABELS[key]}</p>
            <p className="text-lg font-semibold leading-tight" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{formatValue(value, KPI_FORMAT[key])}</p>
            <p className="text-xs mt-0.5 mb-2" style={{ color: 'var(--text-muted)' }}>de {formatValue(target, KPI_FORMAT[key])}</p>
            <div className="rounded-full h-1" style={{ backgroundColor: 'rgb(226, 232, 240)' }}>
              <div className={`h-1 rounded-full ${pctBg(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} />
            </div>
            <p className={`text-xs font-semibold mt-1 tabular-nums ${pctColor(pct)}`}>{pct}%</p>
          </div>
        ))}
      </div>

      {/* Company grid */}
      {companiesLoading ? (
        <p className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>Conectando con Firestore...</p>
      ) : error ? (
        <div className="rounded-xl p-6 text-center" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
          <p className="text-sm font-medium mb-1" style={{ color: '#991B1B' }}>Error de conexión</p>
          <p className="text-xs" style={{ color: '#B91C1C' }}>{error}</p>
        </div>
      ) : dataLoading ? (
        <p className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>Cargando datos...</p>
      ) : filtered.length === 0 ? (
        <p className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>No hay empresas.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((c) => (
            <CompanyCard key={c.id} company={c} kpiData={kpiMap[c.id]}
              audits={auditMap[c.id] || []} lastUpdated={kpiMap[c.id]?.ts} />
          ))}
        </div>
      )}
    </div>
  )
}
