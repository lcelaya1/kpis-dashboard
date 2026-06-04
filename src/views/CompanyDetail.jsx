import { Fragment, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, RefreshCw, AlertTriangle, ChevronUp, ChevronDown, Camera, Lock, LockOpen } from 'lucide-react'
import { useCompany } from '../hooks/useCompanies'
import { useSnapshotSchedules } from '../hooks/useSnapshotSchedules'
import { useAudits, updateAudit } from '../hooks/useAudits'
import { useLiveData, useSnapshot } from '../hooks/useLiveData'
import { upsertSnapshot, setSnapshotLocked } from '../lib/db'
import { fetchCompanyLiveData } from '../lib/sheets'
import KpiCard from '../components/KpiCard'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, AUDIT_TYPES, AUDIT_LABELS, ACTIVE_COHORT_YEAR, pctColor, formatValue } from '../lib/constants'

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

function SnapshotView({ companyId, snapshotLabel, company, scheduledAt }) {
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
      <p className="text-lg font-medium" style={{ color: 'var(--text-secondary)', fontFamily: 'Lora, serif' }}>Pendiente</p>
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
            <span className="text-lg font-medium tabular-nums" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>
              {formatCountdown(scheduledAt, now)}
            </span>
          </div>
        </>
      ) : (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>El snapshot no ha sido capturado todavía.</p>
      )}
      {company && !isScheduledInFuture && (
        <button onClick={capture} disabled={capturing}
          className="inline-flex items-center gap-2 text-sm px-4 py-2 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-40 mx-auto"
          style={{ background: 'var(--text)', color: '#fff' }}>
          <Camera size={13} />
          {capturing ? 'Capturando...' : 'Capturar snapshot'}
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
              <span className="text-xs px-2 py-1 rounded-lg" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
                Desbloqueado — puedes recapturar
              </span>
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
      <KpiDataView companyKpis={data.company_kpis} lanersKpis={filteredLaners} />
    </div>
  )
}

function LanerTable({ laners }) {
  const [sortKey, setSortKey] = useState('name')
  const [sortDir, setSortDir] = useState('asc')

  function toggleSort(k) {
    if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(k); setSortDir('desc') }
  }

  const sorted = [...laners].sort((a, b) => {
    let av = sortKey === 'name' ? a.name : (a[sortKey]?.pct ?? -1)
    let bv = sortKey === 'name' ? b.name : (b[sortKey]?.pct ?? -1)
    if (av < bv) return sortDir === 'asc' ? -1 : 1
    if (av > bv) return sortDir === 'asc' ? 1 : -1
    return 0
  })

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
                  if (!kpi) {
                    return (
                      <Fragment key={k}>
                        <td className="px-3 py-3 w-px text-left whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>—</td>
                        <td className="pl-2 pr-6 py-3 whitespace-nowrap text-left" style={{ color: 'var(--text-muted)' }}>—</td>
                      </Fragment>
                    )
                  }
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

function KpiDataView({ companyKpis, lanersKpis }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {KPI_KEYS.map((k) => (
          <KpiCard key={k} label={KPI_LABELS[k]} kpi={companyKpis?.[k]} />
        ))}
      </div>
      {lanersKpis && lanersKpis.length > 0 && (
        <div>
          <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text-secondary)' }}>LEINNers</h3>
          <LanerTable laners={lanersKpis} />
        </div>
      )}
    </div>
  )
}

function LiveView({ company }) {
  const { data, loading, error, lastUpdated, configChanged, refresh } = useLiveData(company)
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
      {error && <div className="rounded-lg p-3 text-sm" style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}>{error}</div>}
      {loading && <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>Cargando datos live...</p>}
      {!loading && !data && !error && <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>Sin datos configurados</p>}
      {data && <KpiDataView companyKpis={data.company} lanersKpis={data.laners} />}
    </div>
  )
}

function AuditSection({ companyId, audits, onRefresh }) {
  const auditMap = {}
  for (const a of audits) auditMap[a.audit_type] = a

  const RESULTS = ['apto', 'no_apto', 'pendiente']
  const RESULT_LABELS = { apto: 'Apto', no_apto: 'No apto', pendiente: 'Pendiente' }
  const RESULT_ACTIVE = {
    apto: { background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' },
    no_apto: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FCA5A5' },
    pendiente: { background: 'var(--surface-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border)' },
  }

  async function change(type, result) {
    await updateAudit(companyId, type, result)
    onRefresh()
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {AUDIT_TYPES.map((type) => {
        const result = auditMap[type]?.result || 'pendiente'
        const isNoApto = result === 'no_apto'
        return (
          <div key={type} className="rounded-xl p-4" style={{ background: 'var(--surface)', border: isNoApto ? '1px solid #FECACA' : '1px solid var(--border)' }}>
            <p className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{AUDIT_LABELS[type]}</p>
            <div className="flex flex-col gap-1.5">
              {RESULTS.map((r) => (
                <button key={r} onClick={() => change(type, r)}
                  className="text-sm px-3 py-1.5 rounded-lg text-left transition-opacity"
                  style={result === r ? RESULT_ACTIVE[r] : { background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid transparent' }}>
                  {RESULT_LABELS[r]}
                </button>
              ))}
            </div>
            {isNoApto && (
              <p className="text-xs mt-3 flex items-start gap-1" style={{ color: '#B91C1C' }}>
                <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                Deberá repetir esta auditoría en Diciembre para acceder al PFG
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function CompanyDetail() {
  const { id } = useParams()
  const { company, loading } = useCompany(id)
  const { snapshotTabs, scheduleMap } = useSnapshotSchedules()
  const { audits, reload: reloadAudits } = useAudits(id)
  const [activeTab, setActiveTab] = useState('live')

  if (loading) return <p className="text-center py-20 text-sm" style={{ color: 'var(--text-muted)' }}>Cargando...</p>
  if (!company) return <p className="text-center py-20 text-sm" style={{ color: 'var(--text-muted)' }}>Empresa no encontrada</p>

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <Link to="/" className="flex items-center gap-1.5 text-sm w-fit transition-opacity hover:opacity-70"
        style={{ color: 'var(--text-secondary)' }}>
        <ArrowLeft size={14} />
        Volver
      </Link>

      {/* Header */}
      <div>
          <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{company.name}</h1>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{company.lab}</span>
            <span style={{ color: 'var(--text-secondary)' }}>·</span>
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{ACTIVE_COHORT_YEAR}</span>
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

      {activeTab === 'live' && <LiveView company={company} />}
      {activeTab !== 'live' && (
        <SnapshotView
          companyId={id}
          snapshotLabel={activeTab}
          company={company}
          scheduledAt={scheduleMap[activeTab]?.scheduledAt || null}
        />
      )}

      <div>
        <h2 className="text-lg mb-4" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>Auditorías</h2>
        <AuditSection companyId={id} audits={audits} onRefresh={reloadAudits} />
      </div>
    </div>
  )
}
