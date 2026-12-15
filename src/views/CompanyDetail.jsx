import { Fragment, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, RefreshCw, AlertTriangle, ChevronUp, ChevronDown, Camera, Lock, LockOpen } from 'lucide-react'
import { useCompany } from '../hooks/useCompanies'
import { useSnapshotSchedules } from '../hooks/useSnapshotSchedules'
import { useLiveData, useSnapshot } from '../hooks/useLiveData'
import { upsertSnapshot, setSnapshotLocked, getDriveLinks } from '../lib/db'
import { fetchCompanyLiveData } from '../lib/sheets'
import { fetchAllLeinersWithBajas } from '../lib/airtable'
import { fetchAuditSheetData, getCompanyAudits, auditReportUrl } from '../lib/auditSheet'
import { findDriveLink } from '../lib/drive'
import KpiCard from '../components/KpiCard'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, ACTIVE_COHORT_YEAR, pctColor, formatValue } from '../lib/constants'


function computeActiveLanersCount(company) {
  if (!company) return 0
  const excludedSet = new Set((company.excluded_laners || []).map(n => n.toLowerCase()))
  const nameMap = company.laner_name_map || {}
  const activeNames = new Set()
  for (const sheetMap of Object.values(nameMap)) {
    if (!sheetMap || typeof sheetMap !== 'object') continue
    for (const [airtableName, sheetName] of Object.entries(sheetMap)) {
      if (sheetName && !excludedSet.has(sheetName.toLowerCase())) {
        activeNames.add(airtableName.toLowerCase())
      }
    }
  }
  return activeNames.size
}

function formatCountdown(targetDate, now) {
  const diff = targetDate.getTime() - now.getTime()
  if (diff <= 0) return '00d 00h 00m 00s'

  const totalSeconds = Math.floor(diff / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return [
    `${String(days).padStart(2, '0')}d`,
    `${String(hours).padStart(2, '0')}h`,
    `${String(minutes).padStart(2, '0')}m`,
    `${String(seconds).padStart(2, '0')}s`,
  ].join(' ')
}

function SnapshotView({ companyId, snapshotLabel, company, scheduledAt, bajasCount = 0 }) {
  const { data, loading, reload } = useSnapshot(companyId, snapshotLabel)
  const [capturing, setCapturing] = useState(false)
  const [captureError, setCaptureError] = useState(null)
  const [unlocking, setUnlocking] = useState(false)
  const [now, setNow] = useState(() => new Date())

  const isScheduledInFuture = !data && scheduledAt && scheduledAt.getTime() > now.getTime()

  useEffect(() => {
    if (!isScheduledInFuture) return

    const interval = window.setInterval(() => {
      setNow(new Date())
    }, 1000)

    return () => window.clearInterval(interval)
  }, [isScheduledInFuture])

  async function capture() {
    if (!company) return
    setCapturing(true)
    setCaptureError(null)
    try {
      const result = await fetchCompanyLiveData(company)
      if (!result) throw new Error('No se pudieron obtener datos live')
      await upsertSnapshot(companyId, snapshotLabel, result.company, result.laners, company.data_mode)
      reload()
    } catch (e) {
      setCaptureError(e.message)
    }
    setCapturing(false)
  }

  async function unlock() {
    setUnlocking(true)
    await setSnapshotLocked(companyId, snapshotLabel, false)
    reload()
    setUnlocking(false)
  }

  async function lock() {
    await setSnapshotLocked(companyId, snapshotLabel, true)
    reload()
  }

  if (loading) return <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>Cargando...</p>

  if (!data) return (
    <div className="rounded-xl p-16 text-center space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      {isScheduledInFuture && <p className="text-lg font-medium" style={{ color: 'var(--text-secondary)', fontFamily: 'Rubik, sans-serif' }}>Pendiente</p>}
      {isScheduledInFuture ? (
        <>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Este snapshot se desbloqueará el {scheduledAt.toLocaleString('es-ES')}.
          </p>
          <div className="inline-flex flex-col items-center gap-2 rounded-xl px-6 py-4"
            style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)' }}>
            <span className="text-xs uppercase tracking-widest" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
              Cuenta atrás
            </span>
            <span className="text-lg font-medium tabular-nums" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
              {formatCountdown(scheduledAt, now)}
            </span>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: 'var(--accent)' }}>
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <p className="text-lg font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Captura en proceso...</p>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Los datos aparecerán aquí en unos minutos.</p>
        </div>
      )}
      {company && !isScheduledInFuture && (
        <button onClick={capture} disabled={capturing}
          className="inline-flex items-center gap-2 text-sm px-4 py-2 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-40 mx-auto"
          style={{ background: 'var(--text)', color: '#fff' }}>
          <Camera size={13} />
          {capturing ? 'Capturando...' : 'Capturar snapshot manualmente'}
        </button>
      )}
      {captureError && <p className="text-xs" style={{ color: '#991B1B' }}>{captureError}</p>}
    </div>
  )

  const capturedAt = data.created_at?.toDate?.() ?? (data.created_at ? new Date(data.created_at) : null)
  const isLocked = data.locked !== false
  const actExcluded = new Set((company?.excluded_laners || []).filter(Boolean).map(n => n.toLowerCase()))
  const filteredLaners = (data.laners_kpis || []).filter(l => !actExcluded.has(l.name.toLowerCase()))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {capturedAt ? `Capturado: ${capturedAt.toLocaleString('es-ES')}` : ''}
        </p>
        {company && (
          isLocked ? (
            <button onClick={unlock} disabled={unlocking}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}
              title="Desbloquear para recapturar">
              <Lock size={11} />
              {unlocking ? 'Desbloqueando...' : 'Bloqueado'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
<button onClick={capture} disabled={capturing}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
                style={{ background: '#DC2626', color: '#fff' }}>
                <Camera size={11} />
                {capturing ? 'Capturando...' : 'Recapturar'}
              </button>
              <button onClick={lock}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                <LockOpen size={11} />
                Bloquear
              </button>
            </div>
          )
        )}
      </div>
      {captureError && <p className="text-xs" style={{ color: '#991B1B' }}>{captureError}</p>}
      <KpiDataView companyKpis={data.company_kpis} lanersKpis={filteredLaners} bajasCount={bajasCount} />
    </div>
  )
}

function LanerTable({ laners, bajaLaners = [] }) {
  const [sortKey, setSortKey] = useState('name')
  const [sortDir, setSortDir] = useState('asc')

  function toggleSort(k) {
    if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(k); setSortDir('desc') }
  }

  const sorted = [
    ...[...laners].sort((a, b) => {
      let av = sortKey === 'name' ? a.name : (a[sortKey]?.pct ?? -1)
      let bv = sortKey === 'name' ? b.name : (b[sortKey]?.pct ?? -1)
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ? 1 : -1
      return 0
    }).map(l => ({ ...l, isBaja: false })),
    ...bajaLaners.map(l => ({ ...l, isBaja: true })),
  ]

  const SortIcon = ({ k }) => {
    if (sortKey !== k) return null
    return sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />
  }

  return (
    <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)' }}>
      <table className="w-full text-sm table-auto">
        <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
          <tr>
            <th className="text-left px-5 py-3 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}
              onClick={() => toggleSort('name')}>
              <span className="flex items-center gap-1">LEINNer <SortIcon k="name" /></span>
            </th>
            {KPI_KEYS.map((k) => (
              <th key={k} colSpan={2} className="text-left px-4 py-3 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}
                onClick={() => toggleSort(k)}>
                <span className="flex items-center gap-1">{KPI_LABELS[k]} <SortIcon k={k} /></span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody style={{ background: 'var(--surface)' }}>
          {sorted.map((laner, i) => {
            if (laner.isBaja) {
              return (
                <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)', background: '#FEF2F2' }}>
                  <td className="px-5 py-3 font-medium" style={{ color: '#991B1B' }}>{laner.name}</td>
                  {KPI_KEYS.map((k) => {
                    const isMonetary = k === 'facturacion' || k === 'beneficio'
                    const kpi = isMonetary ? laner[k] : null
                    if (!kpi) return (
                      <Fragment key={k}>
                        <td className="px-3 py-3 w-px" colSpan={2} />
                      </Fragment>
                    )
                    return (
                      <Fragment key={k}>
                        <td className="px-3 py-3 w-px text-left whitespace-nowrap" colSpan={2}>
                          <span style={{ color: '#991B1B' }}>{formatValue(kpi.value, KPI_FORMAT[k])}</span>
                        </td>
                      </Fragment>
                    )
                  })}
                </tr>
              )
            }
            const allDone = KPI_KEYS.every(k => (laner[k]?.pct ?? 0) >= 100)
            return (
              <tr key={i} style={{
                borderBottom: '1px solid var(--border-subtle)',
                background: allDone ? '#F0FDF4' : 'var(--surface)',
              }}>
                <td className="px-5 py-3 font-medium flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  {allDone && <span title="Todos los KPIs completados" style={{ color: '#16a34a' }}>✓</span>}
                  {laner.name}
                </td>
                {KPI_KEYS.map((k) => {
                  const kpi = laner[k]
                  if (!kpi) return (
                    <Fragment key={k}>
                      <td className="px-3 py-3 w-px text-left whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>—</td>
                      <td className="pl-2 pr-6 py-3 whitespace-nowrap text-left" style={{ color: 'var(--text-muted)' }}>—</td>
                    </Fragment>
                  )
                  return (
                    <Fragment key={k}>
                      <td className="px-3 py-3 w-px text-left align-top whitespace-nowrap">
                        <span style={{ color: 'var(--text)' }}>{formatValue(kpi.value, KPI_FORMAT[k])}</span>
                      </td>
                      <td className="pl-2 pr-6 py-3 text-left align-top whitespace-nowrap">
                        <span className={`text-xs font-medium tabular-nums ${pctColor(kpi.pct)}`}>{kpi.pct}%</span>
                      </td>
                    </Fragment>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LanersCountCard({ active, bajas }) {
  return (
    <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>LEINNers</p>
        <p className="text-xl font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{active}</p>
      </div>
      <div style={{ borderTop: '1px solid var(--border)' }} />
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>Bajas</p>
        <p className="text-xl font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{bajas}</p>
      </div>
    </div>
  )
}

function KpiDataView({ companyKpis, lanersKpis, bajaLaners = [], bajasCount = 0 }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {KPI_KEYS.map((k) => (
          <KpiCard key={k} label={KPI_LABELS[k]} kpi={companyKpis?.[k]} />
        ))}
      </div>
      {(lanersKpis?.length > 0 || bajaLaners?.length > 0) && (
        <div>
          <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text-secondary)' }}>LEINNers</h3>
          <LanerTable laners={lanersKpis || []} bajaLaners={bajaLaners} />
        </div>
      )}
    </div>
  )
}

function KpiProgressBar({ completed, total }) {
  if (!total) return null
  const pct = Math.round((completed / total) * 100)
  return (
    <div className="flex flex-col gap-1.5" style={{ minWidth: 120 }}>
      <div className="rounded-full overflow-hidden" style={{ height: 6, background: 'rgb(226, 232, 240)' }}>
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: '#16a34a' }} />
      </div>
      <span className="text-xs font-medium" style={{ color: '#16a34a' }}>{completed}/{total}</span>
    </div>
  )
}

function LiveView({ company, onData, bajasCount = 0 }) {
  const { data, loading, error, lastUpdated, configChanged, refresh } = useLiveData(company)

  useEffect(() => {
    if (data && onData) onData(data.laners || [])
  }, [data])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {lastUpdated ? `Actualizado: ${lastUpdated.toLocaleString('es-ES')}` : 'Sin datos en caché'}
        </p>
        <button onClick={refresh} disabled={loading}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
          Actualizar
        </button>
      </div>
      {configChanged && (
        <div className="rounded-lg p-3 text-sm" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
          La configuración de LEINNers ha cambiado. Pulsa Actualizar para recalcular estos KPIs con la nueva configuración.
        </div>
      )}
      {loading && <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>Cargando datos live...</p>}
      {!loading && (error || !data) && (
        <div className="rounded-xl p-8 text-center space-y-2" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)', fontFamily: 'Rubik, sans-serif' }}>Sin datos disponibles</p>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Esta empresa no tiene datos configurados todavía. Ve a <strong>Admin → Empresas</strong> para vincular su hoja de KPIs.
          </p>
        </div>
      )}
      {data && <KpiDataView companyKpis={data.company} lanersKpis={data.laners} bajaLaners={data.bajaLaners || []} bajasCount={bajasCount} />}
    </div>
  )
}

function AuditHeaderPills({ company }) {
  const [sheetData, setSheetData] = useState(null)
  const [driveLinks, setDriveLinks] = useState({})
  useEffect(() => {
    fetchAuditSheetData().then(setSheetData).catch(() => {})
    getDriveLinks().then(setDriveLinks).catch(() => {})
  }, [company?.name])

  const companyAudits = getCompanyAudits(sheetData, company?.name)
  const styleMap = {
    apto:         { background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' },
    no_apto:      { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FCA5A5' },
    apto_condicionado: { background: '#FEF3C7', color: '#92400E', border: '1px solid #FCD34D' },
    no_realizada: { background: '#F3F4F6', color: '#6B7280', border: '1px solid #D1D5DB' },
    pendiente:    { background: '#F3F4F6', color: '#6B7280', border: '1px solid #D1D5DB' },
  }
  const pillLabels = { legal: 'Legal', finanzas: 'Fiscal', tech: 'Tech' }
  const periods = [
    { key: 'may_2026', label: 'May 26' },
    { key: 'dic_2026', label: 'Dic 26' },
  ]

  if (!companyAudits) return (
    <div className="flex gap-4 px-5 py-4 items-center">
      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>—</span>
    </div>
  )

  return (
    <div className="flex gap-4 px-5 py-4 items-start">
      {periods.map(period => (
        <div key={period.key} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>{period.label}</span>
          <div className="flex gap-1.5">
            {Object.entries(pillLabels).map(([typeKey, label]) => {
              const result = companyAudits[typeKey]?.[period.key] || 'pendiente'
              const url = (auditReportUrl(sheetData, company?.name || '', typeKey, period.key) || findDriveLink(driveLinks, company?.name || '', typeKey, period.key))
              const pill = (
                <div className="flex items-center justify-center rounded-lg font-medium text-xs px-2 py-1.5"
                  style={{ ...styleMap[result], cursor: url ? 'pointer' : 'default' }}>
                  {label}
                </div>
              )
              return url ? (
                <a key={typeKey} href={url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                  {pill}
                </a>
              ) : <span key={typeKey}>{pill}</span>
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

const AUDIT_SHEET_TYPES = [
  { key: 'legal',    label: 'Legal' },
  { key: 'finanzas', label: 'Finanzas' },
  { key: 'tech',     label: 'Tech' },
]
const AUDIT_SHEET_PERIODS = [
  { key: 'may_2025', label: 'May 25' },
  { key: 'nov_2025', label: 'Nov 25' },
  { key: 'may_2026', label: 'May 26' },
]
const RESULT_STYLE = {
  apto:        { bg: '#DCFCE7', color: '#166534', border: '#86EFAC', label: 'Apto' },
  no_apto:     { bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5', label: 'No apto' },
  no_realizada:{ bg: '#FEF9C3', color: '#854D0E', border: '#FDE68A', label: 'No realizada' },
  pendiente:   { bg: 'var(--surface-raised)', color: 'var(--text-muted)', border: 'var(--border)', label: 'Pendiente' },
}

function AuditSection({ company }) {
  const [sheetData, setSheetData] = useState(null)
  const [driveLinks, setDriveLinks] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [refreshing, setRefreshing] = useState(false)

  async function load(force = false) {
    try {
      if (force) setRefreshing(true)
      else setLoading(true)
      const data = await fetchAuditSheetData(force)
      setSheetData(data)
      setError(null)
    } catch (e) {
      setError('No se pudo cargar los datos de auditorías')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load()
    getDriveLinks().then(setDriveLinks).catch(() => {})
  }, [])

  const companyAudits = getCompanyAudits(sheetData, company?.name)

  if (loading) return <p className="text-sm py-4" style={{ color: 'var(--text-muted)' }}>Cargando auditorías...</p>
  if (error) return <p className="text-sm py-4" style={{ color: '#991B1B' }}>{error}</p>
  if (!companyAudits) return (
    <p className="text-sm py-4" style={{ color: 'var(--text-muted)' }}>
      No se encontraron datos de auditoría para <strong>{company?.name}</strong> en la hoja de seguimiento.
    </p>
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => load(true)} disabled={refreshing}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-opacity hover:opacity-70 disabled:opacity-40"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Actualizando...' : 'Actualizar desde hoja'}
        </button>
      </div>

      {/* Grid: rows = audit types, cols = periods */}
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
              <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)', width: '30%' }}>Proceso Auditor</th>
              {AUDIT_SHEET_PERIODS.map(p => (
                <th key={p.key} className="text-center px-3 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>{p.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AUDIT_SHEET_TYPES.map((type, ti) => (
              <tr key={type.key} style={{ borderBottom: ti < AUDIT_SHEET_TYPES.length - 1 ? '1px solid var(--border)' : 'none', background: ti % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)' }}>
                <td className="px-4 py-3 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>{type.label}</td>
                {AUDIT_SHEET_PERIODS.map(period => {
                  const result = companyAudits[type.key]?.[period.key] || 'pendiente'
                  const s = RESULT_STYLE[result] || RESULT_STYLE.pendiente
                  const url = (auditReportUrl(sheetData, company?.name || '', type.key, period.key) || findDriveLink(driveLinks, company?.name || '', type.key, period.key))
                  const badge = (
                    <span className="inline-block text-xs px-2.5 py-1 rounded-full font-medium"
                      style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}`, cursor: url ? 'pointer' : 'default' }}>
                      {s.label}
                    </span>
                  )
                  return (
                    <td key={period.key} className="px-3 py-3 text-center">
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                          {badge}
                        </a>
                      ) : badge}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function CompanyDetail() {
  const { id } = useParams()
  const { company, loading } = useCompany(id)
  const { snapshotTabs, scheduleMap } = useSnapshotSchedules()
  const [activeTab, setActiveTab] = useState('live')
  const [activeLaners, setActiveLaners] = useState([])
  const [bajasCount, setBajasCount] = useState(0)

  useEffect(() => {
    if (!company) return
    const companyNameLower = (company.name || '').toLowerCase()
    fetchAllLeinersWithBajas().then(all => {
      const count = all.filter(l => {
        if (!l.isBaja) return false
        if (l.company && l.company.toLowerCase() === companyNameLower) return true
        if (l.companyOrigen && l.companyOrigen.toLowerCase() === companyNameLower) return true
        return false
      }).length
      setBajasCount(count)
    }).catch(() => {})
  }, [company?.id])

  if (loading) return <p className="text-center py-20 text-sm" style={{ color: 'var(--text-muted)' }}>Cargando...</p>
  if (!company) return <p className="text-center py-20 text-sm" style={{ color: 'var(--text-muted)' }}>Empresa no encontrada</p>

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-6">
        <div className="space-y-1">
          <Link to="/" className="flex items-center gap-1.5 text-sm w-fit transition-opacity hover:opacity-70 mb-10"
            style={{ color: 'var(--text-secondary)' }}>
            <ArrowLeft size={14} />
            Volver
          </Link>
          <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{company.name}</h1>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{company.lab}</span>
            <span style={{ color: 'var(--text-secondary)' }}>·</span>
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{ACTIVE_COHORT_YEAR}</span>
          </div>
        </div>
        <div className="flex items-stretch gap-0 flex-shrink-0 rounded-2xl overflow-hidden" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          {/* LEINNers & Bajas */}
          <div className="flex gap-5 px-5 py-4">
            <div>
              <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>LEINNers</p>
              <p className="text-2xl font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{computeActiveLanersCount(company)}</p>
            </div>
            <div>
              <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Bajas</p>
              <p className="text-2xl font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{bajasCount}</p>
            </div>
          </div>

          {/* KPIs acabados donut */}
          {activeLaners.length > 0 && (
            <>
              <div style={{ width: 1, background: 'var(--border)' }} />
              <div className="flex flex-col justify-center px-5 py-4">
                {(() => {
                  const cohort = company.cohort || ACTIVE_COHORT_YEAR
                  const isPostThird = cohort === '4º' || /graduado|🎓/i.test(cohort)
                  const kpiYear = isPostThird ? '3º' : cohort
                  return <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>KPIs {kpiYear} acabados</p>
                })()}
                <KpiProgressBar
                  completed={activeLaners.filter(l => KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)).length}
                  total={activeLaners.length}
                />
              </div>
            </>
          )}

          {/* Auditorías — live from sheet */}
          <div style={{ width: 1, background: 'var(--border)' }} />
          <AuditHeaderPills company={company} />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-0.5 p-1 rounded-xl w-fit" style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)' }}>
        {[{ key: 'live', label: 'Live' }, ...snapshotTabs].map(({ key, label }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className="px-4 py-1.5 rounded-lg text-sm transition-colors"
            style={{
              background: activeTab === key ? 'var(--surface)' : 'transparent',
              color: activeTab === key ? 'var(--text)' : 'var(--text-muted)',
              fontWeight: activeTab === key ? 500 : 400,
              boxShadow: activeTab === key ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
            }}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'live' && <LiveView company={company} onData={setActiveLaners} bajasCount={bajasCount} />}
      {activeTab !== 'live' && (
        <SnapshotView
          companyId={id}
          snapshotLabel={activeTab}
          company={company}
          scheduledAt={scheduleMap[activeTab]?.scheduledAt || null}
          bajasCount={bajasCount}
        />
      )}

      {activeTab === 'live' && (
        <div className="rounded-2xl p-6 space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <h2 className="text-base font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Auditorías</h2>
          <AuditSection company={company} />
        </div>
      )}

    </div>
  )
}
