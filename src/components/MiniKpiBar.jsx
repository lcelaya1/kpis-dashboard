import { pctBg, KPI_LABELS } from '../lib/constants'

export default function MiniKpiBar({ kpiKey, kpi }) {
  const pct = kpi?.pct || 0
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs w-20 shrink-0" style={{ color: 'var(--text-muted)' }}>{KPI_LABELS[kpiKey]}</span>
      <div className="flex-1 rounded-full h-1" style={{ backgroundColor: 'rgb(226, 232, 240)' }}>
        <div className={`h-1 rounded-full ${pctBg(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="text-xs w-8 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>{pct}%</span>
    </div>
  )
}
