import { useState, useEffect } from 'react'
import { TrendingUp, TrendingDown, Minus, ChevronDown } from 'lucide-react'
import { getAllSnapshots } from '../lib/db'
import { useCompanies } from '../hooks/useCompanies'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, formatValue } from '../lib/constants'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'

const SNAPSHOT_KEYS = ['31_mayo', '4_junio', '1_septiembre', 'live_cache']
const SNAPSHOT_LABELS = { '31_mayo': '31 Mayo', '4_junio': '4 Junio', '1_septiembre': '1 Septiembre', live_cache: 'Live' }
const COLORS = { '31_mayo': '#4A5A28', '4_junio': '#7C3AED', '1_septiembre': '#2563EB', live_cache: '#EA580C' }

function Delta({ a, b }) {
  if (a == null || b == null) return <span style={{ color: 'var(--text-muted)' }}>—</span>
  const diff = b - a
  const pct = a !== 0 ? Math.round((diff / Math.abs(a)) * 100) : 0
  if (diff === 0) return <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}><Minus size={11} /> 0%</span>
  if (diff > 0) return <span className="flex items-center gap-1 text-emerald-700"><TrendingUp size={11} /> +{pct}%</span>
  return <span className="flex items-center gap-1 text-red-600"><TrendingDown size={11} /> {pct}%</span>
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl p-3 text-sm" style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
      <p className="font-medium mb-2" style={{ color: 'var(--text)' }}>{label}</p>
      {payload.map(p => (
        <p key={p.name} style={{ color: p.fill }}>{p.name}: {p.value != null ? p.value.toLocaleString('es-ES') : '—'}</p>
      ))}
    </div>
  )
}

export default function Compare() {
  const { companies } = useCompanies()
  const [selectedId, setSelectedId] = useState('')
  const [snapshots, setSnapshots] = useState({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!selectedId) return
    setLoading(true)
    getAllSnapshots(selectedId).then((docs) => {
      const m = {}
      for (const s of docs) m[s.snapshot_label] = s
      setSnapshots(m)
      setLoading(false)
    })
  }, [selectedId])

  const chartData = KPI_KEYS.map(k => {
    const entry = { kpi: KPI_LABELS[k] }
    for (const snap of SNAPSHOT_KEYS) entry[snap] = snapshots[snap]?.company_kpis?.[k]?.value ?? null
    return entry
  })

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Comparar Snapshots</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Compara los KPIs entre períodos</p>
      </div>

      <div className="relative">
        <select value={selectedId} onChange={e => setSelectedId(e.target.value)}
          className="appearance-none text-sm px-3 py-2 pr-10 rounded-lg"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}>
          <option value="">Seleccionar empresa...</option>
          {companies.map(c => <option key={c.id} value={c.id}>{c.name} ({c.lab})</option>)}
        </select>
        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 opacity-50">
          <ChevronDown size={15} />
        </div>
      </div>

      {selectedId && !loading && (
        <>
          <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)', background: 'var(--surface)' }}>
            <table className="w-full text-sm">
              <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
                <tr>
                  <th className="text-left px-5 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>KPI</th>
                  {SNAPSHOT_KEYS.map(k => (
                    <th key={k} className="text-center px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>{SNAPSHOT_LABELS[k]}</th>
                  ))}
                  <th className="text-center px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>Mayo → Sep</th>
                  <th className="text-center px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>Sep → Live</th>
                </tr>
              </thead>
              <tbody>
                {KPI_KEYS.map(k => {
                  const may = snapshots['31_mayo']?.company_kpis?.[k]?.value
                  const sep = snapshots['1_septiembre']?.company_kpis?.[k]?.value
                  const live = snapshots['live_cache']?.company_kpis?.[k]?.value
                  return (
                    <tr key={k} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td className="px-5 py-3 font-medium" style={{ color: 'var(--text)' }}>{KPI_LABELS[k]}</td>
                      <td className="px-4 py-3 text-center" style={{ color: 'var(--text)' }}>{may != null ? formatValue(may, KPI_FORMAT[k]) : '—'}</td>
                      <td className="px-4 py-3 text-center" style={{ color: 'var(--text)' }}>{sep != null ? formatValue(sep, KPI_FORMAT[k]) : '—'}</td>
                      <td className="px-4 py-3 text-center" style={{ color: 'var(--text)' }}>{live != null ? formatValue(live, KPI_FORMAT[k]) : '—'}</td>
                      <td className="px-4 py-3 text-center"><Delta a={may} b={sep} /></td>
                      <td className="px-4 py-3 text-center"><Delta a={sep} b={live} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <h3 className="text-base font-medium mb-5" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Comparación por KPI</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="kpi" stroke="var(--text-muted)" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <YAxis stroke="var(--text-muted)" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, color: 'var(--text-secondary)' }} />
                {SNAPSHOT_KEYS.map(k => (
                  <Bar key={k} dataKey={k} name={SNAPSHOT_LABELS[k]} fill={COLORS[k]} radius={[3, 3, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}

      {loading && <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>Cargando...</p>}
    </div>
  )
}
