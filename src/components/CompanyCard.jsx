import { Link } from 'react-router-dom'
import { KPI_KEYS, AUDIT_TYPES, ACTIVE_COHORT_YEAR } from '../lib/constants'
import MiniKpiBar from './MiniKpiBar'
import AuditBadge from './AuditBadge'

const LAB_SHORT = {
  Barcelona: 'BCN',
  Madrid: 'MAD',
  Málaga: 'MLG',
}

export default function CompanyCard({ company, kpiData, audits, lastUpdated }) {
  const hasData = kpiData?.company != null
  const companyKpis = kpiData?.company || {}

  const auditMap = {}
  for (const a of audits || []) auditMap[a.audit_type] = a

  const hasNoApto = AUDIT_TYPES.some((t) => auditMap[t]?.result === 'no_apto')

  return (
    <Link to={`/company/${company.id}`} className="block group">
      <div
        className="rounded-xl p-5 flex flex-col gap-4 transition-shadow duration-150"
        style={{
          background: 'var(--surface)',
          border: hasNoApto ? '1px solid #FECACA' : '1px solid var(--border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
        onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.08)'}
        onMouseLeave={e => e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.04)'}
      >
        {/* Header */}
        <div className="flex items-baseline justify-between gap-3 min-w-0">
          <h3 className="font-medium text-sm truncate" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{company.name}</h3>
          <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>{LAB_SHORT[company.lab] || company.lab} · {ACTIVE_COHORT_YEAR}</span>
        </div>

        {/* KPI bars or no-data */}
        {hasData ? (
          <div className="flex flex-col gap-1.5">
            {KPI_KEYS.map((k) => (
              <MiniKpiBar key={k} kpiKey={k} kpi={companyKpis[k]} />
            ))}
          </div>
        ) : (
          <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>Sin datos</p>
        )}

        {/* Audit badges */}
        <div className="flex flex-wrap gap-1">
          {AUDIT_TYPES.map((t) => (
            <AuditBadge key={t} type={t} result={auditMap[t]?.result || 'pendiente'} />
          ))}
        </div>
      </div>
    </Link>
  )
}
