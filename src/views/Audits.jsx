import { useState, useEffect, useRef } from 'react'
import { Download, RefreshCw, ChevronDown, Check } from 'lucide-react'
import { useCompanies } from '../hooks/useCompanies'
import { fetchAuditSheetData, getCompanyAudits, auditReportUrl } from '../lib/auditSheet'
import { getDriveLinks } from '../lib/db'
import { findDriveLink } from '../lib/drive'

const PERIODS = [
  { key: 'nov_2023', label: 'Nov 23', historic: true },
  { key: 'may_2024', label: 'May 24', historic: true },
  { key: 'nov_2024', label: 'Nov 24', historic: true },
  { key: 'may_2025', label: 'May 25' },
  { key: 'nov_2025', label: 'Nov 25' },
  { key: 'may_2026', label: 'May 26' },
  { key: 'dic_2026', label: 'Dic 26' },
]
const TYPES = [
  { key: 'legal',    label: 'Legal' },
  { key: 'finanzas', label: 'Finanzas' },
  { key: 'tech',     label: 'Tech' },
]

const RESULT_STYLES = {
  apto:         { background: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0', borderRadius: '8px' },
  apto_condicionado: { background: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A', borderRadius: '8px' },
  no_apto:      { background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA', borderRadius: '8px' },
  no_realizada: { background: '#F3F4F6', color: '#6B7280', border: '1px solid #D1D5DB', borderRadius: '8px' },
  pendiente:    { background: '#F3F4F6', color: '#6B7280', border: '1px solid #D1D5DB', borderRadius: '8px' },
  sin_dato:     { background: 'transparent', color: '#9CA3AF', border: '1px dashed #D1D5DB', borderRadius: '8px' },
}
const RESULT_LABELS  = { apto: 'Apto', apto_condicionado: 'Apto cond.', no_apto: 'No apto', no_realizada: 'Pendiente', pendiente: 'Pendiente', sin_dato: 'Sin dato' }

const LAB_DOT = { Barcelona: '#2563eb', Madrid: '#ea580c', Málaga: '#059669' }
const LAB_SHORT = { Barcelona: 'BCN', Madrid: 'MAD', Málaga: 'MLG' }

export default function Audits() {
  const { companies } = useCompanies()
  const [sheetData, setSheetData]   = useState(null)
  const [driveLinks, setDriveLinks] = useState({})
  const [loading, setLoading]       = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError]           = useState(null)
  const [labFilter, setLabFilter]       = useState('Todas')
  const [resultFilter, setResultFilter] = useState('Todas')
  const [selectedPeriods, setSelectedPeriods] = useState(['dic_2026'])
  const [periodOpen, setPeriodOpen] = useState(false)
  const [labOpen, setLabOpen] = useState(false)
  const [resultOpen, setResultOpen] = useState(false)
  const periodRef = useRef(null)
  const labRef = useRef(null)
  const resultRef = useRef(null)

  useEffect(() => { getDriveLinks().then(setDriveLinks).catch(() => {}) }, [])

  async function load(force = false) {
    try {
      if (force) setRefreshing(true)
      else setLoading(true)
      const data = await fetchAuditSheetData(force)
      setSheetData(data)
      setError(null)
    } catch (e) {
      setError('No se pudo cargar los datos de auditorías desde la hoja')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    function handleClick(e) {
      if (periodRef.current && !periodRef.current.contains(e.target)) setPeriodOpen(false)
      if (labRef.current && !labRef.current.contains(e.target)) setLabOpen(false)
      if (resultRef.current && !resultRef.current.contains(e.target)) setResultOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Helper: get result for a company/type/period
  function getResult(company, typeKey, periodKey) {
    const audits = getCompanyAudits(sheetData, company.name)
    const r = audits?.[typeKey]?.[periodKey]
    if (r && r !== 'pendiente') return r
    return PERIODS.find(p => p.key === periodKey)?.historic ? 'sin_dato' : 'pendiente'
  }

  // Stats
  const totalApto = companies.filter(c =>
    TYPES.every(t => PERIODS.filter(p => !p.historic).every(p => getResult(c, t.key, p.key) === 'apto'))
  ).length
  const totalNoApto = companies.filter(c =>
    TYPES.some(t => PERIODS.filter(p => !p.historic).some(p => getResult(c, t.key, p.key) === 'no_apto'))
  ).length

  // Visible periods
  const visiblePeriods = PERIODS.filter(p => selectedPeriods.includes(p.key))

  function togglePeriod(key) {
    setSelectedPeriods(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    )
  }

  // Filter
  const LABS = ['Todas', 'Barcelona', 'Madrid', 'Málaga']
  let filtered = companies
  if (labFilter !== 'Todas') filtered = filtered.filter(c => c.lab === labFilter)
  if (resultFilter !== 'Todas') {
    filtered = filtered.filter(c =>
      TYPES.some(t => PERIODS.some(p => getResult(c, t.key, p.key) === resultFilter))
    )
  }

  function exportCSV() {
    const header = ['Empresa', 'Lab', ...TYPES.flatMap(t => PERIODS.map(p => `${t.label} ${p.label}`))]
    const rows = filtered.map(c => [
      c.name, c.lab,
      ...TYPES.flatMap(t => PERIODS.map(p => RESULT_LABELS[getResult(c, t.key, p.key)]))
    ])
    const csv = [header, ...rows].map(r => r.join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'auditorias.csv'
    a.click()
  }

  const filterBtn = (active, label, onClick) => (
    <button onClick={onClick}
      className="px-3 py-1 rounded-full text-sm transition-colors"
      style={{
        background: active ? 'var(--text)' : 'var(--surface)',
        color: active ? '#fff' : 'var(--text-secondary)',
        border: '1px solid var(--border)',
      }}>
      {label}
    </button>
  )

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Auditorías</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCSV} disabled={loading}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg transition-opacity hover:opacity-70 disabled:opacity-40"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            <Download size={12} />
            Descargar CSV
          </button>
          <button onClick={() => load(true)} disabled={refreshing}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg transition-opacity hover:opacity-70 disabled:opacity-40"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Actualizando...' : 'Actualizar'}
          </button>
        </div>
      </div>

      {error && <p className="text-sm px-4 py-3 rounded-lg" style={{ background: '#FEE2E2', color: '#991B1B' }}>{error}</p>}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="flex flex-col gap-1" ref={labRef} style={{ position: 'relative' }}>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Lab</span>
          <button onClick={() => setLabOpen(o => !o)}
            className="flex items-center justify-between gap-2 text-sm px-3 py-2 rounded-lg min-w-36"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}>
            <span>{labFilter}</span>
            <ChevronDown size={15} style={{ opacity: 0.5, flexShrink: 0 }} />
          </button>
          {labOpen && (
            <div className="absolute top-full mt-1 z-50 rounded-lg py-1 min-w-36"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
              {LABS.map(l => (
                <button key={l} onClick={() => { setLabFilter(l); setLabOpen(false) }}
                  className="w-full text-left px-3 py-2 text-sm hover:opacity-70 transition-opacity"
                  style={{ color: 'var(--text)', fontWeight: labFilter === l ? 600 : 400, background: labFilter === l ? 'var(--surface-raised)' : 'transparent' }}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1" ref={periodRef} style={{ position: 'relative' }}>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Periodo</span>
          <button onClick={() => setPeriodOpen(o => !o)}
            className="flex items-center justify-between gap-2 text-sm px-3 py-2 rounded-lg min-w-44"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}>
            <span>{selectedPeriods.length === PERIODS.length ? 'Todos los periodos' : selectedPeriods.map(k => PERIODS.find(p => p.key === k)?.label).join(' · ') || 'Ninguno'}</span>
            <ChevronDown size={15} style={{ opacity: 0.5, flexShrink: 0 }} />
          </button>
          {periodOpen && (
            <div className="absolute top-full mt-1 z-50 rounded-lg py-1 min-w-44"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
              {PERIODS.map(p => {
                const checked = selectedPeriods.includes(p.key)
                return (
                  <button key={p.key} onClick={() => togglePeriod(p.key)}
                    className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm hover:opacity-70 transition-opacity"
                    style={{ color: 'var(--text)' }}>
                    <span className="flex items-center justify-center w-4 h-4 rounded" style={{ border: '1.5px solid var(--border)', background: checked ? 'var(--text)' : 'transparent', flexShrink: 0 }}>
                      {checked && <Check size={10} color="#fff" strokeWidth={3} />}
                    </span>
                    {p.label}
                  </button>
                )
              })}
              <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />
              <button onClick={() => { setSelectedPeriods(PERIODS.map(p => p.key)); setPeriodOpen(false) }}
                className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm hover:opacity-70 transition-opacity"
                style={{ color: 'var(--text-secondary)' }}>
                Todos los periodos
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)', background: 'var(--surface)' }}>
        <table className="w-full text-sm border-collapse">
          <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
            {/* Period row */}
            <tr>
              <th className="px-4 py-2" rowSpan={2} style={{ width: 130, minWidth: 130, color: 'var(--text-secondary)', textAlign: 'left', fontWeight: 500, borderRight: '1px solid var(--border)', position: 'sticky', left: 0, zIndex: 2, background: 'var(--surface-raised)' }}>Company</th>
              <th className="px-3 py-2" rowSpan={2} style={{ width: 60, minWidth: 60, color: 'var(--text-secondary)', textAlign: 'left', fontWeight: 500, borderRight: '1px solid var(--border)', position: 'sticky', left: 130, zIndex: 2, background: 'var(--surface-raised)' }}>Lab</th>
              {visiblePeriods.map((p, i) => (
                <th key={p.key} colSpan={3}
                  className="text-center px-2 py-1 text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)', borderRight: i < visiblePeriods.length - 1 ? '1px solid var(--border)' : 'none', borderBottom: '1px solid var(--border)' }}>
                  {p.label}
                </th>
              ))}
            </tr>
            {/* Type row */}
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              {visiblePeriods.map((p, pi) =>
                TYPES.map((t, ti) => (
                  <th key={`${p.key}-${t.key}`}
                    className="text-center px-3 py-1.5 text-xs font-medium"
                    style={{
                      color: 'var(--text-muted)',
                      borderRight: (ti === TYPES.length - 1 && pi < visiblePeriods.length - 1) ? '1px solid var(--border)' : 'none',
                    }}>
                    {t.label}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={11} className="text-center py-12 text-sm" style={{ color: 'var(--text-muted)' }}>Cargando datos...</td></tr>
            ) : filtered.map((c, ci) => (
              <tr key={c.id} style={{ borderBottom: ci < filtered.length - 1 ? '1px solid var(--border)' : 'none', background: 'var(--surface)' }}>
                <td className="px-4 py-2 font-medium" style={{ width: 130, minWidth: 130, color: 'var(--text)', borderRight: '1px solid var(--border)', position: 'sticky', left: 0, zIndex: 1, background: 'var(--surface)' }}>
                  {c.name}
                </td>
                <td className="px-3 py-2" style={{ width: 60, minWidth: 60, color: 'var(--text-muted)', borderRight: '1px solid var(--border)', position: 'sticky', left: 130, zIndex: 1, background: 'var(--surface)' }}>{LAB_SHORT[c.lab] || c.lab}</td>
                {visiblePeriods.map((p, pi) =>
                  TYPES.map((t, ti) => {
                    const r = getResult(c, t.key, p.key)
                    const s = RESULT_STYLES[r]
                    const driveUrl = (auditReportUrl(sheetData, c.name, t.key, p.key) || findDriveLink(driveLinks, c.name, t.key, p.key))
                    return (
                      <td key={`${p.key}-${t.key}`} className="px-2 py-2 text-center"
                        style={{ borderRight: (ti === TYPES.length - 1 && pi < visiblePeriods.length - 1) ? '1px solid var(--border)' : 'none' }}>
                        {driveUrl ? (
                          <a href={driveUrl} target="_blank" rel="noopener noreferrer"
                            className="inline-block px-2 py-1 rounded-full text-xs font-medium hover:opacity-75 transition-opacity"
                            style={{ ...s, textDecoration: 'none' }}>
                            {RESULT_LABELS[r]}
                          </a>
                        ) : (
                          <span className="inline-block px-2 py-1 rounded-full text-xs font-medium" style={s}>
                            {RESULT_LABELS[r]}
                          </span>
                        )}
                      </td>
                    )
                  })
                )}
              </tr>
            ))}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={11} className="text-center py-12 text-sm" style={{ color: 'var(--text-muted)' }}>No hay empresas</td></tr>
            )}
          </tbody>
        </table>
      </div>

    </div>
  )
}
