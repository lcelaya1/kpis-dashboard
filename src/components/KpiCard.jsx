import { pctColor, pctBg, formatValue, KPI_FORMAT } from '../lib/constants'

export default function KpiCard({ label, kpi }) {
  if (!kpi) return (
    <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <p className="text-xs uppercase tracking-widest mb-3" style={{ color: 'var(--text-muted)', fontFamily: 'Rubik, sans-serif', letterSpacing: '0.08em' }}>{label}</p>
      <p style={{ color: 'var(--text-muted)' }}>—</p>
    </div>
  )

  const { value, target, pct } = kpi
  const formatKey = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const fmt = KPI_FORMAT[formatKey] || 'integer'

  return (
    <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <p className="text-xs uppercase tracking-widest mb-3" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{label}</p>
      <div className="mb-3">
        <p className="text-xl font-semibold leading-tight" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
          {formatValue(value, fmt)}
        </p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>de {formatValue(target, fmt)}</p>
      </div>
      <div className="w-full rounded-full h-1" style={{ backgroundColor: 'var(--border)' }}>
        <div className={`h-1 rounded-full ${pctBg(pct || 0)}`} style={{ width: `${Math.min(pct || 0, 100)}%` }} />
      </div>
      <p className={`text-xs font-semibold mt-2 tabular-nums ${pctColor(pct || 0)}`}>{pct || 0}%</p>
    </div>
  )
}
