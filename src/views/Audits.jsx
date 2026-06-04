import { useState, useEffect } from 'react'
import { Download, RefreshCw, CheckCircle, XCircle, Clock, MinusCircle } from 'lucide-react'
import { useCompanies } from '../hooks/useCompanies'
import { fetchAuditSheetData, getCompanyAudits } from '../lib/auditSheet'

const PERIODS = [
  { key: 'may_2025', label: 'May 25' },
  { key: 'nov_2025', label: 'Nov 25' },
  { key: 'may_2026', label: 'May 26' },
]
const TYPES = [
  { key: 'legal',    label: 'Legal' },
  { key: 'finanzas', label: 'Finanzas' },
  { key: 'tech',     label: 'Tech' },
]

const RESULT_STYLES = {
  apto:         { background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' },
  no_apto:      { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' },
  no_realizada: { background: '#FEF9C3', color: '#854D0E', border: '1px solid #FDE68A' },
  pendiente:    { background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
}
const RESULT_LABELS  = { apto: 'Apto', no_apto: 'No apto', no_realizada: 'No realizada', pendiente: 'Pendiente' }
const RESULT_ICONS   = {
  apto:         <CheckCircle size={10} />,
  no_apto:      <XCircle size={10} />,
  no_realizada: <MinusCircle size={10} />,
  pendiente:    <Clock size={10} />,
}

const LAB_DOT = { Barcelona: '#2563eb', Madrid: '#ea580c', Málaga: '#059669' }

export default function Audits() {
  const { companies } = useCompanies()
  const [sheetData, setSheetData]   = useState(null)
  const [loading, setLoading]       = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError]           = useState(null)
  const [labFilter, setLabFilter]   = useState('Todas')
  const [resultFilter, setResultFilter] = useState('Todas')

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

  // Helper: get result for a company/type/period
  function getResult(company, typeKey, periodKey) {
    const audits = getCompanyAudits(sheetData, company.name)
    return audits?.[typeKey]?.[periodKey] || 'pendiente'
  }

  // Stats
  const totalApto = companies.filter(c =>
    TYPES.every(t => PERIODS.every(p => getResult(c, t.key, p.key) === 'apto'))
  ).length
  const totalNoApto = companies.filter(c =>
    TYPES.some(t => PERIODS.some(p => getResult(c, t.key, p.key) === 'no_apto'))
  ).length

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
          <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>Auditorías</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            {loading ? 'Cargando...' : `${totalApto}/${companies.length} empresas con todo apto · ${totalNoApto} con al menos un no apto`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => load(true)} disabled={refreshing}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg transition-opacity hover:opacity-70 disabled:opacity-40"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Actualizando...' : 'Actualizar'}
          </button>
          <button onClick={exportCSV} disabled={loading}
            className="flex items-center gap-2 text-sm px-4 py-2 rounded-lg transition-opacity hover:opacity-70 disabled:opacity-40"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            <Download size={13} />
            Exportar CSV
          </button>
        </div>
      </div>

      {error && <p className="text-sm px-4 py-3 rounded-lg" style={{ background: '#FEE2E2', color: '#991B1B' }}>{error}</p>}

      {/* Filters */}
      <div className="flex gap-6 flex-wrap">
        <div className="flex gap-1.5 flex-wrap">
          {LABS.map(l => filterBtn(labFilter === l, l, () => setLabFilter(l)))}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {['Todas', 'apto', 'no_apto', 'no_realizada', 'pendiente'].map(r =>
            filterBtn(resultFilter === r, r === 'Todas' ? 'Todos' : RESULT_LABELS[r], () => setResultFilter(r))
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)', background: 'var(--surface)' }}>
        <table className="w-full text-sm border-collapse">
          <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
            {/* Period row */}
            <tr>
              <th className="px-5 py-2" rowSpan={2} style={{ color: 'var(--text-secondary)', textAlign: 'left', fontWeight: 500, borderRight: '1px solid var(--border)' }}>Empresa</th>
              <th className="px-4 py-2" rowSpan={2} style={{ color: 'var(--text-secondary)', textAlign: 'left', fontWeight: 500, borderRight: '1px solid var(--border)' }}>Lab</th>
              {PERIODS.map((p, i) => (
                <th key={p.key} colSpan={3}
                  className="text-center px-2 py-2 text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)', borderRight: i < PERIODS.length - 1 ? '1px solid var(--border)' : 'none', borderBottom: '1px solid var(--border)' }}>
                  {p.label}
                </th>
              ))}
            </tr>
            {/* Type row */}
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              {PERIODS.map((p, pi) =>
                TYPES.map((t, ti) => (
                  <th key={`${p.key}-${t.key}`}
                    className="text-center px-3 py-1.5 text-xs font-medium"
                    style={{
                      color: 'var(--text-muted)',
                      borderRight: (ti === TYPES.length - 1 && pi < PERIODS.length - 1) ? '1px solid var(--border)' : 'none',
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
              <tr key={c.id} style={{ borderBottom: ci < filtered.length - 1 ? '1px solid var(--border)' : 'none', background: ci % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)' }}>
                <td className="px-5 py-2.5 font-medium" style={{ color: 'var(--text)', borderRight: '1px solid var(--border)' }}>
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: LAB_DOT[c.lab] || '#888' }} />
                    {c.name}
                  </div>
                </td>
                <td className="px-4 py-2.5" style={{ color: 'var(--text-muted)', borderRight: '1px solid var(--border)' }}>{c.lab}</td>
                {PERIODS.map((p, pi) =>
                  TYPES.map((t, ti) => {
                    const r = getResult(c, t.key, p.key)
                    const s = RESULT_STYLES[r]
                    return (
                      <td key={`${p.key}-${t.key}`} className="px-2 py-2.5 text-center"
                        style={{ borderRight: (ti === TYPES.length - 1 && pi < PERIODS.length - 1) ? '1px solid var(--border)' : 'none' }}>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium" style={s}>
                          {RESULT_ICONS[r]}
                          {RESULT_LABELS[r]}
                        </span>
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
      <p className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
        Datos sincronizados desde la hoja de seguimiento · Los cambios en la hoja se reflejan al actualizar
      </p>
    </div>
  )
}
