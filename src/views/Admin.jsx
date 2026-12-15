import { useState, useEffect } from 'react'
import { Lock, Trash2, Save, TestTube, Camera, ChevronDown, RefreshCw, UserX, UserCheck, AlertTriangle, Plus } from 'lucide-react'
import { db } from '../lib/firebase'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { deleteSnapshotSchedule, getCompanies, saveCompany, getLaners, addLaner, deactivateLaner, getAllAudits, saveSnapshotSchedule, upsertAudit, upsertSnapshot, getSnapshot, setSnapshotLocked, addManualEntries, updateExcludedLaners, updateLanerConfig, getAuditSheetConfig, saveAuditSheetConfig, getDriveLinks, saveDriveLinks, getDriveLinksManual, saveDriveLinksManual } from '../lib/db'
import { invalidateAuditCache } from '../lib/auditSheet'
import { getDriveToken, syncDriveLinks } from '../lib/drive'
import { fetchAllLeiners, fetchAllLeinersWithBajas } from '../lib/airtable'
import { getSheets } from '../lib/sheets'
import { useCompanies } from '../hooks/useCompanies'
import { useSnapshotSchedules } from '../hooks/useSnapshotSchedules'
import { getSheetNames, getSheetRange, fetchCompanyLiveData, colToIndex } from '../lib/sheets'
import { ACTIVE_COHORT_YEAR, AUDIT_TYPES, AUDIT_LABELS, KPI_KEYS, KPI_LABELS, SEED_COMPANIES } from '../lib/constants'

const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || 'leinn2024'
const LAB_SHORT = { Barcelona: 'BCN', Madrid: 'MAD', Málaga: 'MLG' }
const SNAPSHOT_TAG_STYLES = {
  done: { background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' },
  overdue: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' },
  pending: { background: 'var(--surface)', color: '#92400E', border: '1px solid #FDE68A' },
}

const inputCls = "text-sm px-3 py-2 rounded-lg w-full outline-none"
const inputStyle = { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }

function Input({ value, onChange, onBlur, placeholder, type = 'text', className = '', disabled = false }) {
  return <input type={type} value={value} onChange={onChange} onBlur={onBlur} placeholder={placeholder} disabled={disabled}
    className={`${inputCls} ${className}`} style={inputStyle} />
}
function Sel({ value, onChange, children, className = '' }) {
  return (
    <div className="relative">
      <select value={value} onChange={onChange}
        className={`appearance-none pr-10 ${inputCls} ${className}`} style={inputStyle}>{children}</select>
      <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 opacity-50">
        <ChevronDown size={15} />
      </div>
    </div>
  )
}
function Btn({ onClick, disabled, children, variant = 'primary', className = '' }) {
  const s = variant === 'primary'
    ? { background: 'var(--text)', color: '#fff' }
    : { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }
  return (
    <button onClick={onClick} disabled={disabled}
      className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-40 ${className}`}
      style={s}>
      {children}
    </button>
  )
}

// ─── Cell Mapper ─────────────────────────────────────────────────────────────
function CellMapper({ config, onChange, spreadsheetId }) {
  const [sheets, setSheets] = useState([])
  const [preview, setPreview] = useState(null)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!spreadsheetId) return
    getSheetNames(spreadsheetId).then(setSheets).catch(() => {})
  }, [spreadsheetId])

  async function testConnection() {
    setTesting(true); setError(null)
    try {
      const rows = await getSheetRange(spreadsheetId, config.summary_sheet || 'Sheet1')
      setPreview(rows.slice(0, 10))
    } catch (e) { setError(e.message) }
    setTesting(false)
  }

  const kpiCols = config.kpi_columns || {}
  const targets = config.targets || {}
  const upd = (patch) => onChange({ ...config, ...patch })

  return (
    <div className="space-y-4 mt-3 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Hoja</label>
          <Sel value={config.summary_sheet || ''} onChange={e => upd({ summary_sheet: e.target.value })}>
            <option value="">Seleccionar...</option>
            {sheets.map(s => <option key={s} value={s}>{s}</option>)}
          </Sel>
        </div>
        <div>
          <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Col. nombre LEINNer</label>
          <Input value={config.laner_name_col || 'B'} onChange={e => upd({ laner_name_col: e.target.value })} placeholder="B" />
        </div>
        <div>
          <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Fila empresa</label>
          <Sel value={config.company_row || 'last'} onChange={e => upd({ company_row: e.target.value })}>
            <option value="last">Última fila (totales)</option>
            <option value="first">Primera fila</option>
          </Sel>
        </div>
      </div>

      <div>
        <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>Columnas de KPIs</p>
        <div className="grid grid-cols-3 gap-2">
          {[['facturacion_value','Facturación'],['beneficio_value','Beneficio'],['lps_value','LPs'],['bps_value','BPs'],['obvs_value','OBVs']].map(([key, label]) => (
            <div key={key}>
              <label className="text-xs mb-1 block" style={{ color: 'var(--text-muted)' }}>{label} col</label>
              <Input value={kpiCols[key] || ''} onChange={e => upd({ kpi_columns: { ...kpiCols, [key]: e.target.value } })} placeholder="A" />
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>Targets anuales</p>
        <div className="grid grid-cols-3 gap-2">
          {KPI_KEYS.map(k => (
            <div key={k}>
              <label className="text-xs mb-1 block" style={{ color: 'var(--text-muted)' }}>{KPI_LABELS[k]}</label>
              <Input type="number" value={targets[k] || ''} onChange={e => upd({ targets: { ...targets, [k]: parseFloat(e.target.value) || 0 } })} />
            </div>
          ))}
        </div>
      </div>

      <Btn onClick={testConnection} disabled={testing || !config.summary_sheet}>
        <TestTube size={13} />
        {testing ? 'Probando...' : 'Probar conexión'}
      </Btn>

      {error && <div className="text-sm rounded-lg p-3" style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}>{error}</div>}

      {preview && (
        <div>
          <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>Preview (primeras 10 filas)</p>
          <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid var(--border)' }}>
            <table className="text-xs">
              <tbody>
                {preview.map((row, ri) => (
                  <tr key={ri} style={{ background: ri % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)', borderBottom: '1px solid var(--border-subtle)' }}>
                    <td className="px-2 py-1" style={{ color: 'var(--text-muted)', borderRight: '1px solid var(--border)' }}>{ri + 1}</td>
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2 py-1 max-w-24 truncate" style={{ color: 'var(--text)', borderRight: '1px solid var(--border-subtle)' }}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Snapshot button with lock/unlock per company ────────────────────────────
function SnapshotBtn({ company, snapshotLabel }) {
  const [snap, setSnap] = useState(undefined) // undefined=loading, null=none, obj=exists
  const [capturing, setCapturing] = useState(false)
  const [unlocking, setUnlocking] = useState(false)

  useEffect(() => {
    if (!company?.id || !snapshotLabel) return
    setSnap(undefined)
    getSnapshot(company.id, snapshotLabel).then(s => setSnap(s ?? null))
  }, [company?.id, snapshotLabel])

  async function capture() {
    setCapturing(true)
    try {
      const result = await fetchCompanyLiveData(company)
      if (!result) throw new Error('Sin datos')
      await upsertSnapshot(company.id, snapshotLabel, result.company, result.laners, company.data_mode)
      const updated = await getSnapshot(company.id, snapshotLabel)
      setSnap(updated)
    } catch (e) { alert(`Error: ${e.message}`) }
    setCapturing(false)
  }

  async function unlock() {
    setUnlocking(true)
    await setSnapshotLocked(company.id, snapshotLabel, false)
    setSnap(s => ({ ...s, locked: false }))
    setUnlocking(false)
  }

  async function lock() {
    await setSnapshotLocked(company.id, snapshotLabel, true)
    setSnap(s => ({ ...s, locked: true }))
  }

  if (snap === undefined) return (
    <span className="text-xs px-2.5 py-1" style={{ color: 'var(--text-muted)' }}>...</span>
  )

  if (!snap) {
    const scheduledAt = null
    const isPastDue = scheduledAt ? scheduledAt.getTime() <= Date.now() : false
    const hasDashboard = Boolean(company?.spreadsheet_id) || Boolean(company?.sheets_config?.length)
    // Check if all 5 KPI columns are mapped across all sheets (only relevant for sheets_config mode)
    const KPI_COL_KEYS = ['facturacion_col', 'beneficio_col', 'lps_col', 'bps_col', 'obvs_col']
    let missingKpis = false
    if (company?.sheets_config?.length) {
      const covered = new Set()
      for (const sheet of company.sheets_config) {
        for (const k of KPI_COL_KEYS) { if (sheet[k]) covered.add(k) }
      }
      missingKpis = KPI_COL_KEYS.some(k => !covered.has(k))
    }
    const style = hasDashboard
      ? { background: '#FEF3C7', border: '1px solid #FDE68A', color: '#92400E' }
      : { background: '#FEE2E2', border: '1px solid #FECACA', color: '#991B1B' }
    const label = !hasDashboard ? 'Dashboard no vinculado' : missingKpis ? 'Faltan KPIs por vincular' : 'Snapshot pendiente'

    return (
      <button onClick={e => { e.stopPropagation(); capture() }} disabled={capturing}
        className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg disabled:opacity-40 hover:opacity-70"
        style={style}>
        {capturing ? 'Capturando snapshot...' : label}
      </button>
    )
  }

  const isLocked = snap.locked !== false

  if (isLocked) return (
    <button onClick={e => { e.stopPropagation(); unlock() }} disabled={unlocking}
      className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg disabled:opacity-40 hover:opacity-70"
      style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}
      title="Clic para desbloquear y recapturar">
      <Lock size={11} />
      {unlocking ? '...' : 'Bloqueado'}
    </button>
  )

  return (
    <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
      <button onClick={capture} disabled={capturing}
        className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg disabled:opacity-40 hover:opacity-70"
        style={{ background: '#DC2626', color: '#fff' }}>
        <Camera size={11} />
        {capturing ? '...' : 'Recapturar'}
      </button>
      <button onClick={lock}
        className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg hover:opacity-70"
        style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
        <Lock size={11} />
      </button>
    </div>
  )
}

function CompanySnapshotControl({ company, snapshotTabs }) {
  const [snapshotLabel, setSnapshotLabel] = useState(snapshotTabs[0]?.key || '31_mayo')

  useEffect(() => {
    if (!snapshotTabs.some(s => s.key === snapshotLabel)) {
      setSnapshotLabel(snapshotTabs[0]?.key || '31_mayo')
    }
  }, [snapshotTabs, snapshotLabel])

  return (
    <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
      <Sel value={snapshotLabel} onChange={e => setSnapshotLabel(e.target.value)} className="w-auto text-xs px-2.5 py-1">
        {snapshotTabs.map(tab => <option key={tab.key} value={tab.key}>{tab.label}</option>)}
      </Sel>
      <SnapshotBtn company={company} snapshotLabel={snapshotLabel} />
    </div>
  )
}

function CompanySnapshotSummary({ company }) {
  return <SnapshotBtn company={company} snapshotLabel="31_mayo" />
}

function SnapshotStatusTags({ companyId, snapshotTabs, scheduleMap }) {
  const [snapshotMap, setSnapshotMap] = useState({})

  useEffect(() => {
    let cancelled = false

    async function load() {
      const entries = await Promise.all(
        snapshotTabs.map(async ({ key }) => [key, await getSnapshot(companyId, key)])
      )
      if (!cancelled) setSnapshotMap(Object.fromEntries(entries))
    }

    if (companyId) load()
    return () => { cancelled = true }
  }, [companyId, snapshotTabs])

  const now = new Date()

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {snapshotTabs.map(({ key, label }) => {
        const snap = snapshotMap[key]
        const scheduledAt = scheduleMap[key]?.scheduledAt || null
        const status = snap ? 'done' : (scheduledAt && scheduledAt.getTime() <= now.getTime() ? 'overdue' : 'pending')
        return (
          <span key={key}
            className="inline-flex items-center text-xs px-3 py-1.5 rounded-2xl font-medium leading-none"
            style={SNAPSHOT_TAG_STYLES[status]}>
            {label}
          </span>
        )
      })}
    </div>
  )
}

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function buildSnapshotMeta(dateValue) {
  const date = new Date(dateValue)
  const day = date.getDate()
  const month = date.toLocaleString('es-ES', { month: 'long' })
  const label = `${day} ${month.charAt(0).toUpperCase()}${month.slice(1)}`
  const key = `${day}_${month
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()}`
  return { label, key }
}

function SnapshotSchedulesTab() {
  const { schedules, loading, reload } = useSnapshotSchedules()
  const [drafts, setDrafts] = useState([])
  const [savingIds, setSavingIds] = useState(new Set())
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [dirtyIds, setDirtyIds] = useState(new Set())
  const [addModal, setAddModal] = useState(null) // null | { scheduledFor: string }

  useEffect(() => {
    setDrafts(schedules.map(s => ({
      id: s.id,
      key: s.key,
      label: s.label,
      scheduledFor: toLocalInputValue(s.scheduledAt),
    })))
  }, [schedules])

  function updateDraft(id, patch) {
    setDrafts(current => current.map(d => d.id === id ? { ...d, ...patch } : d))
  }

  function markDirty(id) {
    setDirtyIds(current => new Set(current).add(id))
  }

  function openAddModal() {
    const now = new Date()
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    setAddModal({ scheduledFor: toLocalInputValue(next) })
  }

  async function confirmAdd() {
    const id = `snapshot_${Date.now()}`
    const meta = buildSnapshotMeta(addModal.scheduledFor)
    await saveSnapshotSchedule(id, {
      key: meta.key,
      label: meta.label,
      scheduled_for: new Date(addModal.scheduledFor),
    })
    setAddModal(null)
    await reload()
  }

  async function saveDraft(draft) {
    const meta = buildSnapshotMeta(draft.scheduledFor)
    setSavingIds(current => new Set(current).add(draft.id))
    await saveSnapshotSchedule(draft.id, {
      key: meta.key,
      label: meta.label,
      scheduled_for: new Date(draft.scheduledFor),
    })
    await reload()
    setSavingIds(current => {
      const next = new Set(current)
      next.delete(draft.id)
      return next
    })
    setDirtyIds(current => {
      const next = new Set(current)
      next.delete(draft.id)
      return next
    })
  }

  async function removeDraft(id, snapshotKey) {
    setSavingIds(current => new Set(current).add(id))
    await deleteSnapshotSchedule(id, snapshotKey)
    await reload()
    setSavingIds(current => {
      const next = new Set(current)
      next.delete(id)
      return next
    })
  }

  const now = new Date()
  const upcoming = drafts.filter(d => new Date(d.scheduledFor) > now)
  const past = drafts.filter(d => new Date(d.scheduledFor) <= now)

  function renderList(title, items) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{title}</h3>
          {title === 'Programados' && <Btn onClick={openAddModal}><Plus size={13} /> Añadir snapshot</Btn>}
        </div>
        {items.length === 0 && (
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No hay snapshots en esta sección.</p>
        )}
        {items.map(draft => (
          <div key={draft.id} className="rounded-xl p-4 space-y-3" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Nombre</label>
                <Input value={buildSnapshotMeta(draft.scheduledFor).label} onChange={() => {}} disabled className="opacity-70" />
              </div>
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Fecha y hora</label>
                <Input
                  type="datetime-local"
                  value={draft.scheduledFor}
                  onChange={e => {
                    const scheduledFor = e.target.value
                    updateDraft(draft.id, { scheduledFor })
                    markDirty(draft.id)
                  }}
                  onBlur={async () => {
                    if (!dirtyIds.has(draft.id)) return
                    const currentDraft = drafts.find(d => d.id === draft.id)
                    if (!currentDraft) return
                    await saveDraft(currentDraft)
                  }}
                />
              </div>
              <button
                onClick={() => setConfirmDelete({ id: draft.id, key: draft.key, label: buildSnapshotMeta(draft.scheduledFor).label })}
                disabled={savingIds.has(draft.id)}
                className="flex items-center justify-center w-9 h-9 rounded-lg disabled:opacity-40 hover:opacity-70"
                style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}
                title="Eliminar snapshot"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (loading) return <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Cargando snapshots...</p>

  return (
    <div className="space-y-6">
      {renderList('Programados', upcoming)}
      {renderList('Ya ocurridos', past)}

      {addModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: 'rgba(17, 24, 39, 0.45)' }}>
          <div className="w-full max-w-sm rounded-2xl p-6 space-y-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}>
            <h3 className="text-lg" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Nuevo snapshot</h3>
            <div className="space-y-1">
              <label className="text-xs" style={{ color: 'var(--text-muted)' }}>Nombre</label>
              <Input value={buildSnapshotMeta(addModal.scheduledFor).label} onChange={() => {}} disabled className="opacity-70" />
            </div>
            <div className="space-y-1">
              <label className="text-xs" style={{ color: 'var(--text-muted)' }}>Fecha y hora</label>
              <Input
                type="datetime-local"
                value={addModal.scheduledFor}
                onChange={e => setAddModal(m => ({ ...m, scheduledFor: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Btn variant="ghost" onClick={() => setAddModal(null)}>Cancelar</Btn>
              <Btn onClick={confirmAdd}>Guardar</Btn>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: 'rgba(17, 24, 39, 0.45)' }}
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 space-y-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}
          >
            <div>
              <h3 className="text-lg" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Eliminar snapshot</h3>
              <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
                ¿Seguro que quieres eliminar {confirmDelete.label}?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setConfirmDelete(null)}>Cancelar</Btn>
              <button
                onClick={async () => {
                  const { id, key } = confirmDelete
                  setConfirmDelete(null)
                  await removeDraft(id, key)
                }}
                className="text-sm px-4 py-2 rounded-lg hover:opacity-80"
                style={{ background: '#991B1B', color: '#fff' }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Companies Tab ────────────────────────────────────────────────────────────
// ─── Sheet Entry (visual column mapper) ──────────────────────────────────────
const KPI_COLS = [
  { key: 'name_col',        rowKey: 'name_row',        label: 'Nombres',          required: true,  color: '#DBEAFE', text: '#1D4ED8' },
  { key: 'facturacion_col', rowKey: 'facturacion_row', label: 'Facturación',      required: false, color: '#DCFCE7', text: '#16A34A' },
  { key: 'beneficio_col',   rowKey: 'beneficio_row',   label: 'Beneficio', required: false, color: '#CCFBF1', text: '#0F766E' },
  { key: 'lps_col',         rowKey: 'lps_row',         label: 'LPs',              required: false, color: '#FEF3C7', text: '#92400E' },
  { key: 'bps_col',         rowKey: 'bps_row',         label: 'BPs',              required: false, color: '#FED7AA', text: '#9A3412' },
  { key: 'obvs_col',        rowKey: 'obvs_row',        label: 'OBVs',             required: false, color: '#F3E8FF', text: '#6B21A8' },
]

function extractSheetId(input) {
  const m = (input || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
  return m ? m[1] : input.trim()
}

function colIndexToLetter(idx) {
  let result = ''
  let i = idx
  while (i >= 0) {
    result = String.fromCharCode(65 + (i % 26)) + result
    i = Math.floor(i / 26) - 1
  }
  return result
}

function InteractiveSheetTable({ spreadsheetId, sheetName, entry, onChange, companyTotalMode = false }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [activeKpi, setActiveKpi] = useState(null) // which KPI is armed for painting
  const [drag, setDrag] = useState(null)           // { col, startRow, endRow, active }

  useEffect(() => {
    if (!spreadsheetId || !sheetName) return
    setLoading(true)
    getSheetRange(spreadsheetId, sheetName)
      .then(r => { setRows(r); setLoading(false) })
      .catch(() => setLoading(false))
  }, [spreadsheetId, sheetName])

  useEffect(() => {
    function onMouseUp() {
      setDrag(prev => {
        if (!prev?.active) return prev
        return { ...prev, active: false }
      })
    }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
  }, [])

  if (loading) return <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>Cargando hoja...</p>
  if (!rows.length) return null

  const numCols = Math.max(...rows.map(r => r.length), 0)
  const cols = Array.from({ length: numCols }, (_, i) => colIndexToLetter(i))

  // colLetter → { kpiKey, startRow, endRow }
  const colAssigned = {}
  for (const { key, rowKey } of KPI_COLS) {
    if (entry[key]) {
      colAssigned[entry[key]] = {
        kpiKey: key,
        startRow: entry[rowKey] || entry.first_data_row || 1,
        endRow: entry.last_data_row || 9999,
      }
    }
  }

  const activeKpiDef = activeKpi ? KPI_COLS.find(k => k.key === activeKpi) : null
  const dragCol = drag?.col
  const dragMin = drag ? Math.min(drag.startRow, drag.endRow) : null
  const dragMax = drag ? Math.max(drag.startRow, drag.endRow) : null

  function handleMouseDown(e, letter, rowNum) {
    if (!activeKpi) return
    e.preventDefault()
    setDrag({ col: letter, startRow: rowNum, endRow: rowNum, active: true })
  }

  function handleMouseEnter(letter, rowNum) {
    setDrag(prev => {
      if (!prev?.active || prev.col !== letter) return prev
      return { ...prev, endRow: rowNum }
    })
  }

  function handleMouseUp(letter, rowNum) {
    if (!activeKpi || !drag) return
    const startRow = Math.min(drag.startRow, drag.endRow)
    const endRow = Math.max(drag.startRow, drag.endRow)
    const updates = {}
    for (const { key, rowKey } of KPI_COLS) {
      if (entry[key] === drag.col && key !== activeKpi) { updates[key] = ''; updates[rowKey] = null }
    }
    const kpiDef = KPI_COLS.find(k => k.key === activeKpi)
    updates[activeKpi] = drag.col
    updates[kpiDef.rowKey] = startRow
    updates.first_data_row = startRow
    updates.last_data_row = endRow
    onChange({ ...entry, ...updates })
    setDrag(null)
  }

  function clearCol(letter) {
    const updates = {}
    for (const { key, rowKey } of KPI_COLS) {
      if (entry[key] === letter) { updates[key] = ''; updates[rowKey] = null }
    }
    onChange({ ...entry, ...updates })
  }

  return (
    <div className="space-y-2">
      {/* Step 1 — KPI tool selector */}
      <div className="space-y-1">
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {activeKpi ? `"${activeKpiDef.label}" seleccionado — arrastra las celdas en la hoja` : '1. Elige qué quieres marcar · 2. Arrastra las celdas en la hoja'}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {KPI_COLS.filter(k => companyTotalMode ? k.key !== 'name_col' : true).map(k => {
            const col = entry[k.key]
            const row = entry[k.rowKey]
            const ref = col && row ? `${col}${row}` : null
            const isActive = activeKpi === k.key
            return (
              <button key={k.key}
                onClick={() => setActiveKpi(isActive ? null : k.key)}
                className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all"
                style={isActive
                  ? { background: k.color, color: k.text, border: `2px solid ${k.text}`, fontWeight: 600 }
                  : { background: ref ? k.color + '55' : 'var(--surface-raised)', color: ref ? k.text : 'var(--text-muted)', border: `1px solid ${ref ? k.text + '44' : 'var(--border)'}` }}>
                <span className="w-2 h-2 rounded-full" style={{ background: k.color, border: `1px solid ${k.text}` }} />
                {k.label}{k.required ? ' *' : ''}
                {ref && <span className="font-mono text-xs opacity-70">{ref}</span>}
                {ref && (
                  <span onClick={e => { e.stopPropagation(); clearCol(col) }} className="opacity-50 hover:opacity-100 ml-0.5">✕</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Step 2 — Interactive sheet table */}
      <div className="rounded-lg overflow-auto"
        style={{ border: `2px solid ${activeKpiDef ? activeKpiDef.text : 'var(--border)'}`, maxHeight: '520px', userSelect: 'none', transition: 'border-color 0.15s' }}>
        <table className="text-xs" style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
            <tr>
              <th className="px-2 py-1.5" style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)', minWidth: 28 }}>#</th>
              {cols.map(letter => {
                const assigned = colAssigned[letter]
                const kpi = assigned ? KPI_COLS.find(k => k.key === assigned.kpiKey) : null
                return (
                  <th key={letter} className="px-2 py-1.5 font-mono font-semibold text-center"
                    style={{ border: '1px solid var(--border)', minWidth: 40, ...(kpi ? { background: kpi.color, color: kpi.text } : { background: 'var(--surface-raised)', color: 'var(--text-secondary)' }) }}>
                    {letter}
                    {kpi && <div className="text-xs font-normal leading-tight">{kpi.label}</div>}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => {
              const rowNum = ri + 1
              return (
                <tr key={ri} style={{ background: ri % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)' }}>
                  <td className="px-2 py-1 text-center font-mono"
                    style={{ border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: 10 }}>
                    {rowNum}
                  </td>
                  {cols.map((letter, ci) => {
                    const cellValue = row[ci] || ''
                    const assigned = colAssigned[letter]
                    const kpi = assigned ? KPI_COLS.find(k => k.key === assigned.kpiKey) : null
                    const inAssignedRange = kpi && rowNum >= assigned.startRow && rowNum <= assigned.endRow
                    const isRangeStart = kpi && rowNum === assigned.startRow
                    const inDrag = drag?.active && letter === dragCol && rowNum >= dragMin && rowNum <= dragMax

                    let cellStyle = {
                      border: '1px solid var(--border-subtle)',
                      cursor: activeKpi ? 'crosshair' : 'default',
                      color: 'var(--text)',
                    }
                    if (inDrag && activeKpiDef) {
                      cellStyle = { ...cellStyle, background: activeKpiDef.color, color: activeKpiDef.text, outline: `2px solid ${activeKpiDef.text}`, outlineOffset: -2 }
                    } else if (isRangeStart) {
                      cellStyle = { ...cellStyle, background: kpi.color, color: kpi.text, outline: `2px solid ${kpi.text}`, outlineOffset: -2 }
                    } else if (inAssignedRange) {
                      cellStyle = { ...cellStyle, background: kpi.color + '66', color: kpi.text }
                    }

                    return (
                      <td key={ci} style={cellStyle}
                        onMouseDown={e => handleMouseDown(e, letter, rowNum)}
                        onMouseEnter={() => handleMouseEnter(letter, rowNum)}
                        onMouseUp={() => handleMouseUp(letter, rowNum)}>
                        <div className="px-2 py-1 max-w-32 truncate" style={{ minHeight: 24 }}>{cellValue}</div>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const KPI_COLS_NO_NAME = KPI_COLS.filter(k => k.key !== 'name_col')

function SheetEntry({ entry, onChange, onRemove, index }) {
  const isConfigured = Boolean(entry.spreadsheet_id && entry.sheet_name && entry.name_col)
  const [expanded, setExpanded] = useState(!isConfigured)
  const [sheets, setSheets] = useState([])
  const [loadingSheets, setLoadingSheets] = useState(false)

  const sid = entry.spreadsheet_id

  useEffect(() => {
    if (!sid) { setSheets([]); return }
    setLoadingSheets(true)
    getSheets(sid)
      .then(s => { setSheets(s); setLoadingSheets(false) })
      .catch(() => { setSheets([]); setLoadingSheets(false) })
  }, [sid])

  function upd(patch) { onChange({ ...entry, ...patch }) }

  // Collapsed summary row
  if (!expanded) {
    const mappedKpis = KPI_COLS_NO_NAME.filter(k => entry[k.key])
    return (
      <div className="rounded-xl px-4 py-3 flex items-center justify-between gap-3"
        style={{ border: '1px solid var(--border)', background: 'var(--surface-raised)', cursor: 'pointer' }}
        onClick={() => setExpanded(true)}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
            {entry.sheet_name || `Hoja ${index + 1}`}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {mappedKpis.length > 0 ? mappedKpis.map(k => (
              <span key={k.key} className="text-xs px-2 py-0.5 rounded-full font-mono"
                style={{ background: k.color, color: k.text, border: `1px solid ${k.text}44` }}>
                {k.label} {entry[k.key]}{entry[k.rowKey] || ''}
              </span>
            )) : (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Sin KPIs vinculados</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {onRemove && (
            <button onClick={e => { e.stopPropagation(); onRemove() }} className="hover:opacity-60" style={{ color: 'var(--text-muted)' }}>
              <Trash2 size={13} />
            </button>
          )}
          <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl p-4 space-y-4" style={{ border: '1px solid var(--border)', background: 'var(--surface-raised)' }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <button className="text-xs font-semibold uppercase tracking-wide flex items-center gap-1.5"
          style={{ color: 'var(--text-secondary)' }}
          onClick={() => isConfigured && setExpanded(false)}>
          {entry.sheet_name || `Hoja ${index + 1}`}
          {isConfigured && <ChevronDown size={11} style={{ transform: 'rotate(180deg)' }} />}
        </button>
        {onRemove && (
          <button onClick={onRemove} className="hover:opacity-60" style={{ color: 'var(--text-muted)' }}>
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* URL */}
      <div>
        <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>URL de Google Sheets</label>
        <Input
          value={entry._rawUrl || entry.spreadsheet_id || ''}
          onChange={e => {
            const raw = e.target.value
            const id = extractSheetId(raw)
            upd({ _rawUrl: raw, spreadsheet_id: id || '' })
          }}
          placeholder="https://docs.google.com/spreadsheets/d/..."
        />
      </div>

      {/* Tab selector */}
      {sid && (
        <div>
          <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>
            Pestaña {loadingSheets ? '(cargando...)' : ''}
          </label>
          <Sel value={entry.sheet_name || ''} onChange={e => upd({ sheet_name: e.target.value })}>
            <option value="">Seleccionar pestaña...</option>
            {sheets.map(s => <option key={s.id} value={s.title}>{s.title}</option>)}
          </Sel>
        </div>
      )}

      {/* Company-total toggle */}
      {sid && entry.sheet_name && (
        <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
          <input
            type="checkbox"
            checked={!!entry.is_company_total}
            onChange={e => upd({ is_company_total: e.target.checked, name_col: e.target.checked ? undefined : entry.name_col })}
          />
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            KPI de empresa — dividir entre todos los LEINNers
          </span>
        </label>
      )}

      {/* Interactive sheet table with KPI tool selector */}
      {sid && entry.sheet_name && (
        <InteractiveSheetTable
          spreadsheetId={sid}
          sheetName={entry.sheet_name}
          entry={entry}
          onChange={upd}
          companyTotalMode={!!entry.is_company_total}
        />
      )}
    </div>
  )
}

// ─── Companies Tab ────────────────────────────────────────────────────────────
function CompaniesTab() {
  const { companies, reload } = useCompanies()
  const { snapshotTabs, scheduleMap } = useSnapshotSchedules()
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  function startEdit(c) {
    setEditing(c.id)
    setForm({
      name: c.name,
      lab: c.lab,
      sheets_config: c.sheets_config || [],
    })
  }

  async function save() {
    setSaving(true)
    setSaveError(null)
    try {
      const currentCompany = companies.find(c => c.id === editing)
      const configuredSheets = (form.sheets_config || []).filter(s => s.spreadsheet_id && s.sheet_name)
      const validSheets = configuredSheets.filter(s => s.name_col || s.is_company_total)

      if (configuredSheets.length > 0 && validSheets.length === 0) {
        setSaveError('Asigna la columna "Nombres *" en cada hoja (o activa "KPI de empresa") antes de guardar.')
        setSaving(false)
        return
      }

      let payload = {
        name: form.name,
        lab: form.lab,
        color: currentCompany?.color || null,
        active: currentCompany?.active ?? true,
      }

      if (validSheets.length > 0) {
        // Clean each sheet: strip UI-only fields and undefined values before Firestore
        payload.sheets_config = validSheets.map(({ _rawUrl, _id, ...s }) => {
          const clean = {}
          for (const [k, v] of Object.entries(s)) {
            if (v !== undefined) clean[k] = v
          }
          return clean
        })
        payload.data_mode = 'sheets_config'
        payload.spreadsheet_id = null
      } else {
        payload.data_mode = currentCompany?.data_mode || 'auto'
        payload.spreadsheet_id = currentCompany?.spreadsheet_id || null
        payload.sheet_config = currentCompany?.sheet_config || null
        payload.sheets_config = null
      }

      await saveCompany(editing, payload)
      setSaving(false)
      setEditing(null)
      reload()
    } catch (e) {
      setSaveError(`Error al guardar: ${e.message}`)
      setSaving(false)
    }
  }

  const list = companies

  return (
    <div className="space-y-3">
      {list.map(company => (
        <div key={company.id} className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between px-4 py-3 cursor-pointer" style={{ background: 'var(--surface)' }}
            onClick={() => editing === company.id ? setEditing(null) : startEdit(company)}>
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{company.name}</span>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{LAB_SHORT[company.lab] || company.lab} · {ACTIVE_COHORT_YEAR}</span>
            </div>
            <div className="flex items-center gap-2">
              {company.id && (
                <CompanySnapshotSummary company={company} />
              )}
              <ChevronDown size={14} style={{ color: 'var(--text-muted)', transform: editing === company.id ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
            </div>
          </div>

          {editing === company.id && (
            <div className="px-4 pb-4 pt-4 space-y-3" style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)' }}>
              {company.id && (
                <div>
                  <SnapshotStatusTags companyId={company.id} snapshotTabs={snapshotTabs} scheduleMap={scheduleMap} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Nombre</label>
                  <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Nombre empresa" />
                </div>
                <div>
                  <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Lab</label>
                  <Sel value={form.lab} onChange={e => setForm({ ...form, lab: e.target.value })}>
                    <option>Barcelona</option><option>Madrid</option><option>Málaga</option>
                  </Sel>
                </div>
              </div>
              {/* Visual sheet mapper */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Hojas de datos</p>
                  {(form.sheets_config || []).length === 0 && company.spreadsheet_id && (
                    <span className="text-xs px-2 py-0.5 rounded" style={{ background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                      Auto (GENERAL) · {company.spreadsheet_id.slice(0, 12)}...
                    </span>
                  )}
                </div>
                {(form.sheets_config || []).map((entry, i) => (
                  <div key={entry._id || i} onClick={e => e.stopPropagation()}>
                    <SheetEntry
                      index={i}
                      entry={entry}
                      onChange={updated => setForm(f => ({ ...f, sheets_config: f.sheets_config.map((e, j) => j === i ? updated : e) }))}
                      onRemove={(form.sheets_config || []).length > 1 ? () => setForm(f => ({ ...f, sheets_config: f.sheets_config.filter((_, j) => j !== i) })) : null}
                    />
                  </div>
                ))}
                <button
                  onClick={e => { e.stopPropagation(); setForm(f => ({ ...f, sheets_config: [...(f.sheets_config || []), { _id: Date.now(), spreadsheet_id: '', sheet_name: '', first_data_row: 2 }] })) }}
                  className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg w-full justify-center transition-opacity hover:opacity-70"
                  style={{ border: '1px dashed var(--border)', color: 'var(--text-muted)', background: 'transparent' }}>
                  <Plus size={11} /> Añadir hoja
                </button>
              </div>
              {saveError && (
                <div className="text-xs rounded-lg px-3 py-2" style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}>
                  {saveError}
                </div>
              )}
              <div className="flex gap-2 pt-1">
                <Btn onClick={save} disabled={saving}><Save size={13} />{saving ? 'Guardando...' : 'Guardar'}</Btn>
                <Btn variant="ghost" onClick={() => { setEditing(null); setSaveError(null) }}>Cancelar</Btn>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ─── LEINNers Tab ───────────────────────────────────────────────────────────────
function norm(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}

function autoMatch(airtableName, firstName, sheetNames, usedNames = new Set()) {
  if (!sheetNames?.length) return ''

  const nFull = norm(airtableName)
  const aParts = nFull.split(/\s+/)
  const aSurname = aParts.length > 1 ? aParts[aParts.length - 1] : ''
  const aFirst = norm(firstName) || aParts[0] || ''
  const available = sheetNames.filter(name => !usedNames.has(name))
  if (!available.length) return ''

  const scored = available
    .map(name => {
      const ns = norm(name)
      const sParts = ns.split(/\s+/)
      const sFirst = sParts[0] || ''
      const sSurname = sParts.length > 1 ? sParts[sParts.length - 1] : ''
      const singleWord = sParts.length === 1

      let score = -1
      if (ns === nFull) score = 100
      else if (singleWord && ns === aFirst) score = 95
      else if (sFirst === aFirst) score = 90
      else if (singleWord && (ns.startsWith(aFirst) || aFirst.startsWith(ns))) score = 80
      else if (aSurname && sSurname && (sSurname === aSurname || sSurname.startsWith(aSurname) || aSurname.startsWith(sSurname))) score = 60
      else if (aSurname && singleWord && ns === aSurname) score = 40

      return { name, score, singleWord }
    })
    .filter(candidate => candidate.score >= 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (a.singleWord !== b.singleWord) return a.singleWord ? -1 : 1
      return a.name.localeCompare(b.name)
    })

  return scored[0]?.name || ''
}

function LanersTab() {
  const { companies, reload: reloadCompanies } = useCompanies()
  const [selectedCompanyId, setSelectedCompanyId] = useState('')
  useEffect(() => {
    if (!selectedCompanyId && companies.length > 0) setSelectedCompanyId(companies[0].id)
  }, [companies])
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0)
  const [hasAutoVinculado, setHasAutoVinculado] = useState(false)
  const [confirmRevincular, setConfirmRevincular] = useState(false)
  const [airtableLeiners, setAirtableLeiners] = useState([])
  const [sheetNamesByIndex, setSheetNamesByIndex] = useState({}) // sheetIndex → string[]
  const [nameMap, setNameMap] = useState({})                     // sheetName → { airtableFullName → sheetPersonName }
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saveMessage, setSaveMessage] = useState(null)
  const [monetaryIncluded, setMonetaryIncluded] = useState(new Set())    // sheet-only unlinked names whose money counts
  const [bajasMonetaryOn, setBajasMonetaryOn] = useState(new Set())      // airtable baja fullNames whose money counts

  const company = companies.find(c => c.id === selectedCompanyId)
  const sheetsConfig = (company?.sheets_config || []).filter(s => !s.is_company_total)
  const hasMultipleSheets = sheetsConfig.length > 1

  // Names for the currently selected sheet tab
  const sheetNames = sheetNamesByIndex[selectedSheetIndex] || []

  async function loadNamesFromSheetCfg(cfg) {
    if (!cfg?.spreadsheet_id || !cfg?.sheet_name || !cfg?.name_col) return []
    const rows = await getSheetRange(cfg.spreadsheet_id, cfg.sheet_name)
    const nameIdx = colToIndex(cfg.name_col)
    const startRow = (cfg.name_row || cfg.first_data_row || 2) - 1
    const endRow = cfg.last_data_row != null ? cfg.last_data_row - 1 : rows.length - 1
    const names = []
    for (let i = startRow; i <= endRow && i < rows.length; i++) {
      const name = (rows[i]?.[nameIdx] || '').toString().trim()
      if (name) names.push(name)
    }
    return names
  }

  async function load() {
    if (!company) return
    setLoading(true); setError(null); setSaveMessage(null)
    try {
      const atRecords = await fetchAllLeinersWithBajas()
      setAirtableLeiners(atRecords)

      // Load names per sheet
      let namesByIdx = {}
      if (sheetsConfig.length > 0) {
        const results = await Promise.all(sheetsConfig.map((cfg, i) => loadNamesFromSheetCfg(cfg)))
        results.forEach((names, i) => { namesByIdx[i] = names })
      } else {
        const sheetResult = await fetchCompanyLiveData({ ...company, excluded_laners: [] })
        namesByIdx[0] = (sheetResult?.laners || []).map(l => l.name)
      }
      setSheetNamesByIndex(namesByIdx)

      // Build per-sheet name map
      const savedRaw = company.laner_name_map || {}
      // Detect old flat format (values are strings) vs new per-sheet format (values are objects)
      const firstVal = Object.values(savedRaw)[0]
      const isOldFormat = firstVal !== undefined && typeof firstVal === 'string'
      const savedBySheet = isOldFormat
        ? { [sheetsConfig[0]?.sheet_name || '_']: savedRaw }
        : savedRaw

      const initial = {}
      const cfgNames = sheetsConfig.length > 0 ? sheetsConfig : [null]
      cfgNames.forEach((cfg, i) => {
        const key = cfg?.sheet_name || '_'
        const names = namesByIdx[i] || []
        const savedSheet = savedBySheet[key] || {}
        const sheetMap = {}
        const cNameLower = company.name.toLowerCase()
        const companyRecords = atRecords.filter(l =>
          (l.company && l.company.toLowerCase() === cNameLower) ||
          (l.isBaja && l.companyOrigen && l.companyOrigen.toLowerCase() === cNameLower)
        )
        const usedNames = new Set()

        companyRecords.forEach(l => {
          const savedValue = savedSheet[l.fullName]
          sheetMap[l.fullName] = savedValue !== undefined ? savedValue : ''
          if (savedValue) usedNames.add(savedValue)
        })

        companyRecords.forEach(l => {
          if (l.isBaja || sheetMap[l.fullName]) return
          const match = autoMatch(l.fullName, l.firstName, names, usedNames)
          if (match) {
            sheetMap[l.fullName] = match
            usedNames.add(match)
          }
        })
        initial[key] = sheetMap
      })
      setNameMap(initial)

      const monetaryExcluded = new Set((company.monetary_excluded_laners || []).filter(Boolean))
      const actExcluded = (company.excluded_laners || []).filter(Boolean)
      setMonetaryIncluded(new Set(actExcluded.filter(n => !monetaryExcluded.has(n))))
      setBajasMonetaryOn(new Set((company.baja_monetary_on || []).filter(Boolean)))
    } catch (e) { setError(e.message) }
    setLoading(false)
  }

  useEffect(() => {
    if (company) {
      setSelectedSheetIndex(0)
      setHasAutoVinculado(Boolean(company.auto_vinculado))
      load()
    }
  }, [selectedCompanyId])

  const currentSheetKey = sheetsConfig[selectedSheetIndex]?.sheet_name || '_'
  const currentSheetMap = nameMap[currentSheetKey] || {}
  const allMappedAirtableNames = new Set(
    Object.values(nameMap).flatMap(map =>
      Object.entries(map || {})
        .filter(([, sheetPersonName]) => Boolean(sheetPersonName))
        .map(([airtableName]) => airtableName)
    )
  )
  const companyNameLower = (company?.name || '').toLowerCase()
  const companyLeiners = airtableLeiners.filter(l =>
    l.company && l.company.toLowerCase() === companyNameLower
  )
  const active = companyLeiners.filter(l => !l.isBaja)
  const bajas = airtableLeiners.filter(l => {
    if (!l.isBaja) return false
    // baja with current TC matching this company
    if (l.company && l.company.toLowerCase() === companyNameLower) return true
    // baja with TC Origen matching this company (was in this company when they left)
    if (l.companyOrigen && l.companyOrigen.toLowerCase() === companyNameLower) return true
    // sheet-only person (no airtable record) already mapped
    if (!l.company && !l.companyOrigen) return allMappedAirtableNames.has(l.fullName)
    return false
  })
  const mapped = new Set(Object.values(currentSheetMap).filter(Boolean))
  const unlinked = sheetNames.filter(n => !mapped.has(n))

  function setMap(fullName, val) {
    setNameMap(m => ({ ...m, [currentSheetKey]: { ...(m[currentSheetKey] || {}), [fullName]: val } }))
  }

  function getAvailableOptions(fullName) {
    const currentValue = currentSheetMap[fullName] || ''
    const usedByOthers = new Set(
      Object.entries(currentSheetMap)
        .filter(([otherFullName, mapped]) => otherFullName !== fullName && mapped)
        .map(([, mapped]) => mapped)
    )
    const unassigned = sheetNames.filter(name => !usedByOthers.has(name))
    if (currentValue && !unassigned.includes(currentValue)) {
      return [currentValue, ...unassigned]
    }
    return unassigned
  }

  function buildAutoMap(baseMap = {}, overwrite = false) {
    const nextMap = overwrite ? {} : { ...baseMap }
    const usedNames = new Set(Object.values(nextMap).filter(Boolean))

    active.forEach(l => {
      if (!overwrite && nextMap[l.fullName]) return
      const match = autoMatch(l.fullName, l.firstName, sheetNames, usedNames)
      if (match) {
        nextMap[l.fullName] = match
        usedNames.add(match)
      }
    })

    return nextMap
  }

  function computeExclusions(map) {
    const allMapped = new Set(Object.values(map).flatMap(m => Object.values(m).filter(Boolean)))
    const allNames = Object.values(sheetNamesByIndex).flat()

    // Collect baja sheet names
    const bajaSheetNames = new Set()
    for (const [, sheetMap] of Object.entries(map)) {
      for (const baja of bajas) {
        const mappedName = sheetMap[baja.fullName]
        if (mappedName) bajaSheetNames.add(mappedName)
      }
    }

    // Unlinked = in sheet but not mapped to any active leinner (excludes baja names too)
    const unlinked = allNames.filter(n => !allMapped.has(n))

    // excluded = unlinked + baja sheet names (bajas never count for activity KPIs or appear in table)
    const excluded = [...unlinked, ...bajaSheetNames]

    // monetaryExcluded: unlinked names not opted in + baja names not opted in
    const monetaryExcluded = unlinked.filter(n => !monetaryIncluded.has(n))
    for (const [, sheetMap] of Object.entries(map)) {
      for (const baja of bajas) {
        const mappedName = sheetMap[baja.fullName]
        if (!mappedName) continue
        if (!bajasMonetaryOn.has(baja.fullName)) monetaryExcluded.push(mappedName)
      }
    }

    return { excluded, monetaryExcluded }
  }

  async function save() {
    setSaving(true); setError(null); setSaveMessage(null)
    const { excluded, monetaryExcluded } = computeExclusions(nameMap)
    try {
      await updateLanerConfig(selectedCompanyId, { excludedLaners: excluded, monetaryExcludedLaners: monetaryExcluded, nameMap, bajaMonetaryOn: [...bajasMonetaryOn] })
      await reloadCompanies()
      setSaveMessage('Configuración guardada. Para ver el cambio en KPIs, abre la empresa y pulsa Actualizar.')
    } catch (e) { setError(e.message) }
    setSaving(false)
  }

  async function runAutoVincular(overwrite = false) {
    const sheetMap = buildAutoMap(nameMap[currentSheetKey] || {}, overwrite)
    const newMap = { ...nameMap, [currentSheetKey]: sheetMap }
    setNameMap(newMap)
    setHasAutoVinculado(true)
    // Auto-save immediately
    const { excluded, monetaryExcluded } = computeExclusions(newMap)
    try {
      await updateLanerConfig(selectedCompanyId, { excludedLaners: excluded, monetaryExcludedLaners: monetaryExcluded, nameMap: newMap, autoVinculado: true, bajaMonetaryOn: [...bajasMonetaryOn] })
      await reloadCompanies()
    } catch (e) { setError(e.message) }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Sel value={selectedCompanyId} onChange={e => setSelectedCompanyId(e.target.value)} className="max-w-xs">
          <option value="">Seleccionar empresa...</option>
          {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Sel>
        {selectedCompanyId && (
          <button onClick={load} disabled={loading}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg disabled:opacity-40"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
            Actualizar
          </button>
        )}
      </div>

      {error && <p className="text-sm rounded-lg p-3" style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}>{error}</p>}
      {saveMessage && <p className="text-sm rounded-lg p-3" style={{ background: '#ECFDF5', color: '#166534', border: '1px solid #BBF7D0' }}>{saveMessage}</p>}

      {loading && <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Cargando desde Airtable y hoja...</p>}

      {!loading && companyLeiners.length > 0 && (
        <div className="space-y-8">
          {/* Sheet tabs + auto-vincular */}
          {hasMultipleSheets && (
            <div className="flex items-center gap-3">
              <div className="flex gap-0.5 p-1 rounded-xl w-fit" style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)' }}>
                {sheetsConfig.map((cfg, i) => (
                  <button key={i} onClick={() => setSelectedSheetIndex(i)}
                    className="px-3 py-1.5 rounded-lg text-xs transition-colors"
                    style={{
                      background: selectedSheetIndex === i ? 'var(--surface)' : 'transparent',
                      color: selectedSheetIndex === i ? 'var(--text)' : 'var(--text-muted)',
                      fontWeight: selectedSheetIndex === i ? 500 : 400,
                      boxShadow: selectedSheetIndex === i ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                    }}>
                    {cfg.sheet_name || `Hoja ${i + 1}`}
                    <span className="ml-1.5 font-normal" style={{ color: 'var(--text-muted)' }}>
                      {(sheetNamesByIndex[i] || []).length}
                    </span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  if (hasAutoVinculado) { setConfirmRevincular(true); return }
                  runAutoVincular(false)
                }}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
                style={hasAutoVinculado
                  ? { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }
                  : { background: 'var(--text)', color: '#fff' }}>
                {hasAutoVinculado ? 'Revincular' : 'Auto-vincular'}
              </button>
            </div>
          )}

          {/* Combined table */}
          {(() => {
            const sheetColLabel = hasMultipleSheets
              ? (sheetsConfig[selectedSheetIndex]?.sheet_name || `Hoja ${selectedSheetIndex + 1}`)
              : 'Hoja KPI'
            return (
              <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
                      <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)', width: '45%' }}>
                        Nombre en Airtable
                      </th>
                      <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)', width: '55%' }}>
                        Nombre en {sheetColLabel}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* LEINNers 3º */}
                    {active.map((l, i) => (
                      <tr key={l.id} style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--surface)' }}>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <UserCheck size={13} style={{ color: '#16a34a', flexShrink: 0 }} />
                            <span style={{ color: 'var(--text)' }}>{l.fullName}</span>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{l.lab}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <Sel value={currentSheetMap[l.fullName] || ''} onChange={e => setMap(l.fullName, e.target.value)}>
                            <option value="">Sin vincular</option>
                            {getAvailableOptions(l.fullName).map(n => <option key={n} value={n}>{n}</option>)}
                          </Sel>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}

          {bajas.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium flex items-baseline gap-2" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
                Bajas en Airtable
                <span className="text-xs font-normal" style={{ color: 'var(--text-muted)', fontFamily: 'inherit' }}>(LPs/BPs/OBVs nunca cuentan · vincula a la hoja para decidir si su Facturación/Beneficio cuenta)</span>
              </h3>
              <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
                      <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)', width: '35%' }}>Nombre en Airtable</th>
                      <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-muted)', width: '50%' }}>
                        {hasMultipleSheets ? (sheetsConfig[selectedSheetIndex]?.sheet_name || `Hoja ${selectedSheetIndex + 1}`) : 'Hoja KPI'}
                      </th>
                      <th className="text-center px-4 py-2.5 text-xs font-medium whitespace-nowrap" style={{ color: 'var(--text-muted)', width: '15%' }}>¿Contar Fact/Ben?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bajas.map((l, i) => {
                      const mapped = currentSheetMap[l.fullName]
                      const moneyOn = bajasMonetaryOn.has(l.fullName)
                      return (
                        <tr key={l.id} style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--surface)' }}>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <UserX size={13} style={{ color: '#B45309', flexShrink: 0 }} />
                              <span style={{ color: 'var(--text-muted)' }}>{l.fullName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <Sel value={mapped || ''} onChange={e => setMap(l.fullName, e.target.value)}>
                              <option value="">Sin vincular</option>
                              {getAvailableOptions(l.fullName).map(n => <option key={n} value={n}>{n}</option>)}
                            </Sel>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            {mapped && (
                              <input
                                type="checkbox"
                                checked={moneyOn}
                                onChange={() => setBajasMonetaryOn(prev => {
                                  const next = new Set(prev)
                                  next.has(l.fullName) ? next.delete(l.fullName) : next.add(l.fullName)
                                  return next
                                })}
                                className="w-4 h-4 cursor-pointer"
                                style={{ accentColor: '#16a34a' }}
                              />
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {unlinked.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium flex items-baseline gap-2" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
                Solo en hoja
                <span className="text-xs font-normal" style={{ color: 'var(--text-muted)', fontFamily: 'inherit' }}>(nombres en la hoja KPI sin registro en Airtable)</span>
              </h3>
              <div className="space-y-1">
                {unlinked.map(n => (
                  <div key={n} className="px-3 py-2 rounded-lg" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                    <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <Btn onClick={save} disabled={saving}>
            <Save size={13} />
            {saving ? 'Guardando...' : 'Guardar configuración'}
          </Btn>
        </div>
      )}

      {!loading && selectedCompanyId && companyLeiners.length === 0 && !error && (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          No se encontraron LEINNers en Airtable para esta empresa. Verifica que el nombre de la empresa coincida exactamente.
        </p>
      )}

      {confirmRevincular && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: 'rgba(17, 24, 39, 0.45)' }}>
          <div className="w-full max-w-md rounded-2xl p-6 space-y-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}>
            <div>
              <h3 className="text-lg" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Revincular nombres</h3>
              <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
                Esto sobreescribirá los vínculos actuales con los resultados del auto-match. Los cambios manuales que hayas hecho se perderán.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setConfirmRevincular(false)}>Cancelar</Btn>
              <button
                onClick={() => {
                  setConfirmRevincular(false)
                  runAutoVincular(true)
                }}
                className="text-sm px-4 py-2 rounded-lg hover:opacity-80"
                style={{ background: 'var(--text)', color: '#fff' }}>
                Sí, revincular
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Manual Entry Tab ─────────────────────────────────────────────────────────
function ManualEntryTab() {
  const { companies } = useCompanies()
  const [selectedCompany, setSelectedCompany] = useState('')
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split('T')[0])
  const [laners, setLEINNers] = useState([])
  const [companyEntry, setCompanyEntry] = useState({})
  const [lanerEntries, setLanerEntries] = useState({})
  const [saving, setSaving] = useState(false)

  const manualCompanies = companies.filter(c => c.data_mode === 'manual')
  useEffect(() => { if (selectedCompany) getLEINNers(selectedCompany).then(setLEINNers) }, [selectedCompany])

  function KpiInputs({ entry, setEntry }) {
    return (
      <div className="grid grid-cols-5 gap-2">
        {KPI_KEYS.map(k => (
          <div key={k}>
            <label className="text-xs mb-1 block" style={{ color: 'var(--text-muted)' }}>{KPI_LABELS[k]}</label>
            <input type="number" value={entry[k] || ''} onChange={e => setEntry({ ...entry, [k]: parseFloat(e.target.value) || 0 })}
              className="w-full text-xs px-2 py-1.5 rounded-lg" style={inputStyle} placeholder="0" />
            <input type="number" value={entry[`${k}_target`] || ''} onChange={e => setEntry({ ...entry, [`${k}_target`]: parseFloat(e.target.value) || 0 })}
              className="w-full text-xs px-2 py-1 rounded-lg mt-1" style={{ ...inputStyle, color: 'var(--text-muted)' }} placeholder="target" />
          </div>
        ))}
      </div>
    )
  }

  async function save() {
    setSaving(true)
    const rows = [
      { company_id: selectedCompany, laner_id: null, entry_date: entryDate, ...companyEntry },
      ...laners.map(l => ({ company_id: selectedCompany, laner_id: l.id, entry_date: entryDate, ...lanerEntries[l.id] })).filter(e => Object.keys(e).length > 4),
    ]
    await addManualEntries(rows)
    setSaving(false); alert('Guardado')
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <Sel value={selectedCompany} onChange={e => setSelectedCompany(e.target.value)} className="max-w-xs">
          <option value="">Empresa...</option>
          {manualCompanies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Sel>
        <Input type="date" value={entryDate} onChange={e => setEntryDate(e.target.value)} className="max-w-xs" />
      </div>

      {selectedCompany && (
        <div className="space-y-4">
          <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>KPIs empresa</h3>
            <KpiInputs entry={companyEntry} setEntry={setCompanyEntry} />
          </div>
          {laners.map(l => (
            <div key={l.id} className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>{l.name}</h3>
              <KpiInputs entry={lanerEntries[l.id] || {}} setEntry={e => setLanerEntries({ ...lanerEntries, [l.id]: e })} />
            </div>
          ))}
          <Btn onClick={save} disabled={saving}>{saving ? 'Guardando...' : 'Guardar entradas'}</Btn>
        </div>
      )}
    </div>
  )
}

// ─── Audits Admin Tab ─────────────────────────────────────────────────────────

const EMPTY_PERIOD = { period_key: '', finanzas_col: '', legal_col: '', tech_col: '' }
const EMPTY_SHEET = { spreadsheet_id: '', tab_name: '', company_col: '', periods: [{ ...EMPTY_PERIOD }] }

const PERIOD_PALETTES = [
  { bg: '#DBEAFE', text: '#1D4ED8' },
  { bg: '#DCFCE7', text: '#16A34A' },
  { bg: '#FEF3C7', text: '#92400E' },
  { bg: '#F3E8FF', text: '#6B21A8' },
  { bg: '#FFE4E6', text: '#9F1239' },
]
const EMPRESA_PALETTE  = { bg: '#F3F4F6', text: '#374151' }
const FINANZAS_PALETTE = { bg: '#DCFCE7', text: '#16A34A' }
const LEGAL_PALETTE    = { bg: '#DBEAFE', text: '#1D4ED8' }
const TECH_PALETTE     = { bg: '#F3E8FF', text: '#6B21A8' }

function buildAuditCols(periods) {
  const cols = [
    { id: 'empresa', label: 'Empresa', required: true, ...EMPRESA_PALETTE },
  ]
  for (let pi = 0; pi < periods.length; pi++) {
    const p = periods[pi]
    const key = p.period_key || `Período ${pi + 1}`
    cols.push(
      { id: `${pi}__finanzas`, label: `${key} · Financiera`, periodIdx: pi, field: 'finanzas_col', ...FINANZAS_PALETTE },
      { id: `${pi}__legal`,    label: `${key} · Legal`,      periodIdx: pi, field: 'legal_col',    ...LEGAL_PALETTE    },
      { id: `${pi}__tech`,     label: `${key} · Tech`,       periodIdx: pi, field: 'tech_col',     ...TECH_PALETTE     },
    )
  }
  return cols
}

function getAuditColValue(sheet, colDef) {
  if (colDef.id === 'empresa') return sheet.company_col || ''
  return sheet.periods[colDef.periodIdx]?.[colDef.field] || ''
}

function setAuditColValue(sheet, colDef, letter) {
  if (colDef.id === 'empresa') return { ...sheet, company_col: letter }
  const periods = sheet.periods.map((p, i) =>
    i === colDef.periodIdx ? { ...p, [colDef.field]: letter } : p
  )
  return { ...sheet, periods }
}

function AuditSheetMapper({ sheet, onChange }) {
  const [rows, setRows] = useState([])
  const [loadingRows, setLoadingRows] = useState(false)
  const [activeId, setActiveId] = useState(null)
  const [drag, setDrag] = useState(null)  // { col, startRow, endRow, active }

  useEffect(() => {
    if (!sheet.spreadsheet_id || !sheet.tab_name) { setRows([]); return }
    setLoadingRows(true)
    getSheetRange(sheet.spreadsheet_id, sheet.tab_name)
      .then(r => { setRows(r); setLoadingRows(false) })
      .catch(() => setLoadingRows(false))
  }, [sheet.spreadsheet_id, sheet.tab_name])

  useEffect(() => {
    function onMouseUp() {
      setDrag(prev => prev?.active ? { ...prev, active: false } : prev)
    }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
  }, [])

  const auditCols = buildAuditCols(sheet.periods)
  const activeColDef = activeId ? auditCols.find(c => c.id === activeId) : null

  const letterAssigned = {}
  for (const cd of auditCols) {
    const val = getAuditColValue(sheet, cd)
    if (val) letterAssigned[val] = cd
  }

  function assignCol(letter) {
    if (!activeId || !activeColDef) return
    const current = getAuditColValue(sheet, activeColDef)
    if (current === letter) {
      onChange(setAuditColValue(sheet, activeColDef, ''))
    } else {
      let updated = sheet
      const prev = letterAssigned[letter]
      if (prev && prev.id !== activeId) updated = setAuditColValue(updated, prev, '')
      onChange(setAuditColValue(updated, activeColDef, letter))
    }
    setActiveId(null)
    setDrag(null)
  }

  if (!sheet.spreadsheet_id || !sheet.tab_name) return null

  const numCols = rows.length ? Math.max(...rows.map(r => r.length), 0) : 0
  const colLetters = Array.from({ length: numCols }, (_, i) => colIndexToLetter(i))

  return (
    <div className="space-y-2">
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
        {activeColDef
          ? `"${activeColDef.label}" seleccionado — arrastra las celdas en la hoja`
          : '1. Elige qué quieres marcar · 2. Arrastra las celdas en la hoja'}
      </p>

      {/* Tool chips */}
      <div className="flex flex-wrap gap-1.5">
        {auditCols.map(cd => {
          const val = getAuditColValue(sheet, cd)
          const isActive = activeId === cd.id
          return (
            <button key={cd.id}
              onClick={() => setActiveId(isActive ? null : cd.id)}
              className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all"
              style={isActive
                ? { background: cd.bg, color: cd.text, border: `2px solid ${cd.text}`, fontWeight: 600 }
                : { background: val ? cd.bg + '88' : 'var(--surface-raised)', color: val ? cd.text : 'var(--text-muted)', border: `1px solid ${val ? cd.text + '44' : 'var(--border)'}` }}>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cd.bg, border: `1px solid ${cd.text}` }} />
              {cd.label}{cd.required ? ' *' : ''}
              {val && <span className="font-mono text-xs opacity-70">{val}</span>}
              {val && (
                <span onClick={e => { e.stopPropagation(); onChange(setAuditColValue(sheet, cd, '')) }}
                  className="opacity-50 hover:opacity-100 ml-0.5">✕</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Table */}
      {loadingRows
        ? <p className="text-xs py-3 text-center" style={{ color: 'var(--text-muted)' }}>Cargando hoja…</p>
        : rows.length > 0 && (
          <div className="rounded-lg overflow-auto"
            style={{ border: `2px solid ${activeColDef ? activeColDef.text : 'var(--border)'}`, maxHeight: '400px', userSelect: 'none', transition: 'border-color 0.15s' }}>
            <table className="text-xs" style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                <tr>
                  <th className="px-2 py-1.5" style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)', minWidth: 28 }}>#</th>
                  {colLetters.map(letter => {
                    const assigned = letterAssigned[letter]
                    const isDragging = drag?.col === letter
                    const display = isDragging ? activeColDef : assigned
                    return (
                      <th key={letter}
                        className="px-2 py-1.5 font-mono font-semibold text-center"
                        style={{
                          border: '1px solid var(--border)', minWidth: 40,
                          cursor: activeId ? 'crosshair' : 'default',
                          ...(display
                            ? { background: display.bg, color: display.text }
                            : { background: 'var(--surface-raised)', color: 'var(--text-secondary)' }),
                        }}>
                        {letter}
                        {display && <div className="text-xs font-normal leading-tight truncate max-w-16">{display.label.split(' · ')[1] || display.label}</div>}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} style={{ background: ri % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)' }}>
                    <td className="px-2 py-1 text-center font-mono"
                      style={{ border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: 10 }}>{ri + 1}</td>
                    {colLetters.map((letter, ci) => {
                      const assigned = letterAssigned[letter]
                      const dragMin = drag ? Math.min(drag.startRow, drag.endRow) : null
                      const dragMax = drag ? Math.max(drag.startRow, drag.endRow) : null
                      const inDragRange = drag?.active && drag.col === letter && ri >= dragMin && ri <= dragMax
                      return (
                        <td key={ci}
                          onMouseDown={e => {
                            if (!activeId) return
                            e.preventDefault()
                            setDrag({ col: letter, startRow: ri, endRow: ri, active: true })
                          }}
                          onMouseEnter={() => {
                            setDrag(prev => {
                              if (!prev?.active || prev.col !== letter) return prev
                              return { ...prev, endRow: ri }
                            })
                          }}
                          onMouseUp={() => {
                            if (drag?.active) assignCol(drag.col)
                          }}
                          style={{
                            border: '1px solid var(--border-subtle)',
                            cursor: activeId ? 'crosshair' : 'default',
                            color: 'var(--text)',
                            ...(inDragRange
                              ? { background: activeColDef.bg, color: activeColDef.text, outline: `2px solid ${activeColDef.text}`, outlineOffset: -2 }
                              : assigned ? { background: assigned.bg + '55', color: assigned.text } : {}),
                          }}>
                          <div className="px-2 py-1 max-w-32 truncate" style={{ minHeight: 24 }}>{row[ci] || ''}</div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  )
}

function SheetConfigCard({ sheet, idx, onChange, onRemove, expanded, onToggle }) {
  const [tabNames, setTabNames] = useState([])
  const [loadingTabs, setLoadingTabs] = useState(false)
  const [sheetError, setSheetError] = useState(null)

  useEffect(() => {
    if (!sheet.spreadsheet_id) { setTabNames([]); return }
    setLoadingTabs(true)
    setSheetError(null)
    getSheetNames(sheet.spreadsheet_id)
      .then(setTabNames)
      .catch(e => { setTabNames([]); setSheetError(e.message) })
      .finally(() => setLoadingTabs(false))
  }, [sheet.spreadsheet_id])

  const currentYear = new Date().getFullYear()
  const YEAR_OPTIONS = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3]

  function addPeriod() {
    onChange({ ...sheet, periods: [...sheet.periods, { ...EMPTY_PERIOD }] })
  }

  function removePeriod(pi) {
    onChange({ ...sheet, periods: sheet.periods.filter((_, i) => i !== pi) })
  }

  function updatePeriodPart(pi, part, val) {
    const p = sheet.periods[pi]
    const [month, year] = (p.period_key || '_').split('_')
    const newMonth = part === 'month' ? val : (month || 'may')
    const newYear  = part === 'year'  ? val : (year  || String(currentYear))
    const periods = sheet.periods.map((pp, i) => i === pi ? { ...pp, period_key: `${newMonth}_${newYear}` } : pp)
    onChange({ ...sheet, periods })
  }

  const label = sheet.tab_name
    ? `${sheet.tab_name}`
    : sheet.spreadsheet_id ? 'Sin pestaña' : 'Nueva hoja'

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      {/* Header — always visible, click to toggle */}
      <div onClick={onToggle}
        className="flex items-center justify-between px-4 py-3 cursor-pointer hover:opacity-80 transition-opacity"
        style={{ background: 'var(--surface)' }}>
        <div className="flex items-center gap-2">
          <ChevronDown size={14} style={{ color: 'var(--text-muted)', transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
            Hoja {idx + 1}
            {sheet.tab_name && <span className="font-normal text-xs ml-2" style={{ color: 'var(--text-muted)' }}>{label}</span>}
          </p>
        </div>
        <button onClick={e => { e.stopPropagation(); onRemove() }} className="hover:opacity-70 p-1" style={{ color: 'var(--text-muted)' }}>
          <Trash2 size={13} />
        </button>
      </div>

      {/* Body — only when expanded */}
      {expanded && <div className="px-4 pb-4 space-y-4" style={{ borderTop: '1px solid var(--border)' }}>

      {/* Sheet ID */}
      <div>
        <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>URL o ID del Google Sheet</p>
        <input
          value={sheet.spreadsheet_id}
          onChange={e => onChange({ ...sheet, spreadsheet_id: extractSheetId(e.target.value), tab_name: '', company_col: '', periods: sheet.periods.map(p => ({ ...p, finanzas_col: '', legal_col: '', tech_col: '' })) })}
          placeholder="https://docs.google.com/spreadsheets/d/…"
          className="w-full text-xs px-2.5 py-1.5 rounded-lg outline-none"
          style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }} />
        {loadingTabs && <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Cargando pestañas…</p>}
        {sheetError && <p className="text-xs mt-1" style={{ color: '#DC2626' }}>{sheetError}</p>}
      </div>

      {/* Tab name */}
      {(tabNames.length > 0 || sheet.tab_name) && (
        <div>
          <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Pestaña</p>
          {tabNames.length > 0 ? (
            <div className="relative">
              <select
                value={sheet.tab_name}
                onChange={e => onChange({ ...sheet, tab_name: e.target.value, company_col: '', periods: sheet.periods.map(p => ({ ...p, finanzas_col: '', legal_col: '', tech_col: '' })) })}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg appearance-none pr-7 outline-none"
                style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }}>
                <option value="">Selecciona pestaña…</option>
                {tabNames.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
            </div>
          ) : (
            <input
              value={sheet.tab_name}
              onChange={e => onChange({ ...sheet, tab_name: e.target.value })}
              placeholder="25/26 FINAL"
              className="w-full text-xs px-2.5 py-1.5 rounded-lg outline-none"
              style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }} />
          )}
        </div>
      )}

      {/* Period keys — define period names before mapping columns */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium" style={{ color: 'var(--text)' }}>Períodos de auditoría</p>
          <button onClick={addPeriod}
            className="flex items-center gap-1 text-xs hover:opacity-70"
            style={{ color: 'var(--text-muted)' }}>
            <Plus size={12} /> Añadir
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {sheet.periods.map((p, pi) => {
            const pal = PERIOD_PALETTES[pi % PERIOD_PALETTES.length]
            const [month, year] = (p.period_key || '_').split('_')
            return (
              <div key={pi} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5"
                style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)' }}>
                <span className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: pal.bg, border: `1px solid ${pal.text}` }} />
                <div className="relative">
                  <select value={month || 'may'} onChange={e => updatePeriodPart(pi, 'month', e.target.value)}
                    className="text-xs appearance-none pr-4 outline-none bg-transparent"
                    style={{ color: 'var(--text)' }}>
                    <option value="may">Mayo</option>
                    <option value="nov">Noviembre</option>
                    <option value="dic">Diciembre</option>
                  </select>
                  <ChevronDown size={10} className="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                </div>
                <div className="relative">
                  <select value={year || String(currentYear)} onChange={e => updatePeriodPart(pi, 'year', e.target.value)}
                    className="text-xs appearance-none pr-4 outline-none bg-transparent"
                    style={{ color: 'var(--text)' }}>
                    {YEAR_OPTIONS.map(y => <option key={y} value={String(y)}>{y}</option>)}
                  </select>
                  <ChevronDown size={10} className="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                </div>
                {sheet.periods.length > 1 && (
                  <button onClick={() => removePeriod(pi)} className="hover:opacity-70 ml-1" style={{ color: 'var(--text-muted)' }}>
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Interactive column mapper */}
      {sheet.tab_name && (
        <AuditSheetMapper sheet={sheet} onChange={onChange} />
      )}

      </div>}
    </div>
  )
}

function AuditsAdminTab({ onSaved }) {
  const [sheets, setSheets] = useState([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [expandedIdx, setExpandedIdx] = useState(0)
  useEffect(() => {
    getAuditSheetConfig().then(cfg => {
      if (cfg?.sheets?.length) setSheets(cfg.sheets)
      else setSheets([{ ...EMPTY_SHEET, periods: [{ ...EMPTY_PERIOD }] }])
      setLoading(false)
    })
  }, [])

  async function save() {
    setSaving(true)
    setExpandedIdx(null)
    await saveAuditSheetConfig({ sheets })
    invalidateAuditCache()
    setSaving(false)
    onSaved()
  }

  function updateSheet(i, val) {
    setSheets(prev => prev.map((s, idx) => idx === i ? val : s))
  }

  function addSheet() {
    setSheets(prev => {
      setExpandedIdx(prev.length)
      return [...prev, { ...EMPTY_SHEET, periods: [{ ...EMPTY_PERIOD }] }]
    })
  }

  function removeSheet(i) {
    setSheets(prev => prev.filter((_, idx) => idx !== i))
  }

  if (loading) return <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Cargando…</p>

  return (
    <div className="space-y-4">
      <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
        Configura las hojas de Google Sheets de donde se leen los resultados de auditorías. Los datos se actualizan automáticamente desde las hojas.
      </p>

      {sheets.map((s, i) => (
        <SheetConfigCard key={i} sheet={s} idx={i}
          expanded={expandedIdx === i}
          onToggle={() => setExpandedIdx(expandedIdx === i ? null : i)}
          onChange={val => updateSheet(i, val)}
          onRemove={() => removeSheet(i)} />
      ))}

      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={addSheet}
          className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl hover:opacity-70"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}>
          <Plus size={14} /> Añadir hoja
        </button>
        <button onClick={save} disabled={saving}
          className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl hover:opacity-70 disabled:opacity-40"
          style={{ background: 'var(--text)', color: '#fff' }}>
          <Save size={14} /> {saving ? 'Guardando…' : 'Guardar configuración'}
        </button>
      </div>
    </div>
  )
}

// ─── Informes de Auditorías Tab ───────────────────────────────────────────────

const INFORME_PERIODS = [
  { key: 'nov_2025', label: 'Nov 25' },
  { key: 'may_2026', label: 'May 26' },
]
const INFORME_TYPES = [
  { key: 'finanzas', label: 'Finanzas', bg: FINANZAS_PALETTE.bg, color: FINANZAS_PALETTE.text },
  { key: 'legal',    label: 'Legal',    bg: LEGAL_PALETTE.bg,    color: LEGAL_PALETTE.text },
  { key: 'tech',     label: 'Tech',     bg: TECH_PALETTE.bg,     color: TECH_PALETTE.text },
]

function InformesTab() {
  const { companies } = useCompanies()
  const [links, setLinks] = useState({})
  const [manualLinks, setManualLinks] = useState({})   // manual overrides, survive sync
  const [edits, setEdits] = useState({})               // unsaved in-session edits
  const [selectedPeriod, setSelectedPeriod] = useState('may_2026')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [syncStatus, setSyncStatus] = useState(null)

  function loadLinks() {
    setLoading(true)
    Promise.all([getDriveLinks(), getDriveLinksManual()])
      .then(([auto, manual]) => { setLinks(auto || {}); setManualLinks(manual || {}); setLoading(false) })
      .catch(() => setLoading(false))
  }

  useEffect(() => { loadLinks() }, [])

  async function syncDrive() {
    setSyncing(true)
    setSyncStatus(null)
    try {
      const token = await getDriveToken()
      const newLinks = await syncDriveLinks(token)
      await saveDriveLinks(newLinks)
      // Only update auto links — manual overrides and unsaved edits are preserved
      setLinks(newLinks)
      setSyncStatus({ count: Object.keys(newLinks).length })
      setTimeout(() => setSyncStatus(null), 3000)
    } catch (e) {
      setSyncStatus({ error: e.message })
      setTimeout(() => setSyncStatus(null), 5000)
    } finally {
      setSyncing(false)
    }
  }

  // Drive files for a given type + period, for dropdown options
  function filesForType(typeKey, periodKey) {
    const typeKeywords = { finanzas: ['financier', 'finanzas'], legal: ['legal'], tech: ['tech', 'tecnol'] }
    const keywords = typeKeywords[typeKey] || [typeKey]
    const [pm, py] = (periodKey || '').split('_')
    const periodMonths = { may: ['mayo', 'may'], nov: ['noviembre', 'nov', 'november'] }
    const monthVariants = periodMonths[pm] || []
    const inPeriod = new Map()
    const outOfPeriod = new Map()
    for (const [key, val] of Object.entries(links)) {
      const parts = key.split('__')
      const matchesType = parts[1] === typeKey || keywords.some(k => val.fileName.toLowerCase().includes(k))
      if (!matchesType) continue
      if (typeKey === 'finanzas' && !val.fileName.toLowerCase().endsWith('.pdf')) continue
      const keyPeriod = parts[2]
      const fn = val.fileName.toLowerCase()
      const matchesPeriod = keyPeriod === periodKey ||
        (py && fn.includes(py) && monthVariants.some(m => fn.includes(m)))
      if (matchesPeriod) inPeriod.set(val.url, val)
      else outOfPeriod.set(val.url, val)
    }
    const sorted = (map) => [...map.values()].sort((a, b) => a.fileName.localeCompare(b.fileName))
    return [
      ...sorted(inPeriod),
      ...sorted(outOfPeriod).map(f => ({ ...f, otherPeriod: true })),
    ]
  }

  // URLs already assigned to some company for a given type+period (excluding a specific company)
  function takenUrls(typeKey, excludeCompanyName) {
    const taken = new Set()
    for (const c of companies) {
      if (c.name === excludeCompanyName) continue
      const assignment = getAssignment(c.name, typeKey)
      if (assignment) taken.add(assignment.url)
    }
    return taken
  }

  // Auto-match: key-based first, then filename-based fallback
  function autoMatch(companyName, typeKey, periodKey) {
    const name = companyName.trim().toLowerCase()
    const exact = links[`${name}__${typeKey}__${periodKey}`]
    if (exact) return exact

    // Key-based fuzzy
    for (const [key, val] of Object.entries(links)) {
      const [kc, kt, kp] = key.split('__')
      if (kt !== typeKey || kp !== periodKey) continue
      if (name.includes(kc) || kc.includes(name)) return val
    }

    // Filename-based fallback: company name + period year + type keyword in filename
    const typeKeywords = { finanzas: ['financier', 'finanzas'], legal: ['legal'], tech: ['tech', 'tecnol'] }
    const [periodMonth, periodYear] = periodKey.split('_')
    const keywords = typeKeywords[typeKey] || [typeKey]
    const nameWords = name.split(/\s+/).filter(w => w.length > 2)

    for (const val of Object.values(links)) {
      const fn = val.fileName.toLowerCase()
      if (!fn.includes(periodYear)) continue
      if (!keywords.some(k => fn.includes(k))) continue
      if (nameWords.some(w => fn.includes(w))) return val
    }

    return null
  }

  // Get current assignment: edits → saved manual overrides → auto-match from Drive
  function getAssignment(companyName, typeKey) {
    const editKey = `${companyName.toLowerCase().trim()}__${typeKey}__${selectedPeriod}`
    if (editKey in edits) return edits[editKey] || null
    if (manualLinks[editKey]) return manualLinks[editKey]
    return autoMatch(companyName, typeKey, selectedPeriod)
  }

  function setAssignment(companyName, typeKey, url) {
    const editKey = `${companyName.toLowerCase().trim()}__${typeKey}__${selectedPeriod}`
    const allFiles = { ...links, ...manualLinks }
    const file = url ? Object.values(allFiles).find(v => v.url === url) || null : null
    setEdits(prev => ({ ...prev, [editKey]: file || '' }))
  }

  async function save() {
    setSaving(true)
    setSaveStatus(null)
    try {
      // Merge edits into manualLinks (separate from auto Drive links)
      const newManual = { ...manualLinks }
      for (const [key, val] of Object.entries(edits)) {
        if (!val) delete newManual[key]
        else newManual[key] = val
      }
      await saveDriveLinksManual(newManual)
      setManualLinks(newManual)
      setEdits({})
      setSaveStatus('ok')
      setTimeout(() => setSaveStatus(null), 3000)
    } catch (e) {
      setSaveStatus('error')
      setTimeout(() => setSaveStatus(null), 5000)
    } finally {
      setSaving(false)
    }
  }

  const [expandedType, setExpandedType] = useState(null)

  const hasEdits = Object.keys(edits).length > 0
  const linkedInPeriod = INFORME_TYPES.reduce((n, t) =>
    n + companies.filter(c => getAssignment(c.name, t.key)).length, 0)
  const totalInPeriod = companies.length * INFORME_TYPES.length

  if (loading) return <p className="text-sm py-4" style={{ color: 'var(--text-muted)' }}>Cargando informes…</p>

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex items-center gap-3 flex-wrap">
        <Sel value={selectedPeriod} onChange={e => setSelectedPeriod(e.target.value)} className="max-w-xs">
          {INFORME_PERIODS.map(p => (
            <option key={p.key} value={p.key}>{p.label}</option>
          ))}
        </Sel>
        <span className="text-xs px-2.5 py-1 rounded-full" style={{ background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
          {linkedInPeriod} / {totalInPeriod} vinculados
        </span>
        <div style={{ flex: 1 }} />
        <button onClick={syncDrive} disabled={syncing || saving}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg disabled:opacity-40 hover:opacity-70"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Sincronizando…' : 'Sincronizar Drive'}
        </button>
        {hasEdits && (
          <button onClick={save} disabled={saving}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl hover:opacity-70 disabled:opacity-40"
            style={{ background: 'var(--text)', color: '#fff' }}>
            <Save size={14} /> {saving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        )}
      </div>
      {syncStatus && (
        <p className="text-sm px-3 py-2 rounded-lg" style={syncStatus.error
          ? { background: '#FEE2E2', color: '#991B1B' }
          : { background: '#DCFCE7', color: '#166534' }}>
          {syncStatus.error ? `Error al sincronizar: ${syncStatus.error}` : `Drive sincronizado — ${syncStatus.count} informes enlazados`}
        </p>
      )}

      {saveStatus === 'ok' && (
        <p className="text-sm px-3 py-2 rounded-lg" style={{ background: '#DCFCE7', color: '#166534' }}>
          Vínculos guardados correctamente
        </p>
      )}
      {saveStatus === 'error' && (
        <p className="text-sm px-3 py-2 rounded-lg" style={{ background: '#FEE2E2', color: '#991B1B' }}>
          Error al guardar. Inténtalo de nuevo.
        </p>
      )}

      {/* One accordion per audit type */}
      <div className="space-y-2">
        {INFORME_TYPES.map(t => {
          const options = filesForType(t.key, selectedPeriod)
          const linked = companies.filter(c => getAssignment(c.name, t.key)).length
          const total = companies.length
          const allLinked = linked === total
          const open = expandedType === t.key

          return (
            <div key={t.key} className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)', background: 'var(--surface)' }}>
              {/* Type header */}
              <button
                onClick={() => setExpandedType(open ? null : t.key)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left hover:opacity-80 transition-opacity"
                style={{ background: 'var(--surface)' }}>
                <span className="text-sm font-semibold flex-1" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>
                  {t.label}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full"
                  style={{
                    background: allLinked ? '#DCFCE7' : linked > 0 ? '#FEF9C3' : 'var(--surface-raised)',
                    color: allLinked ? '#166534' : linked > 0 ? '#854D0E' : 'var(--text-muted)',
                    border: `1px solid ${allLinked ? '#BBF7D0' : linked > 0 ? '#FDE68A' : 'var(--border)'}`,
                  }}>
                  {linked}/{total} vinculados
                </span>
                <ChevronDown size={15} style={{ opacity: 0.4, flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </button>

              {/* Expanded: one row per company */}
              {open && (
                <div style={{ borderTop: '1px solid var(--border)' }}>
                  {companies.map((c, ci) => {
                    const assignment = getAssignment(c.name, t.key)
                    const isEdited = `${c.name.toLowerCase().trim()}__${t.key}__${selectedPeriod}` in edits
                    const taken = takenUrls(t.key, c.name)
                    const availableOptions = options.filter(f => !taken.has(f.url) || f.url === assignment?.url)
                    return (
                      <div key={c.id} className="flex items-center gap-3 px-4 py-2.5"
                        style={{ borderTop: ci > 0 ? '1px solid var(--border)' : 'none', background: ci % 2 === 0 ? 'var(--surface-raised)' : 'var(--surface)' }}>
                        <span className="text-sm font-medium w-28 shrink-0 flex items-center gap-1.5" style={{ color: assignment ? 'var(--text)' : 'var(--text-muted)' }}>
                          {c.name}
                          {isEdited && <span className="text-xs px-1 py-0.5 rounded" style={{ background: '#FEF9C3', color: '#854D0E' }}>·</span>}
                        </span>
                        <div className="relative flex-1">
                          <select
                            value={assignment?.url || ''}
                            onChange={e => setAssignment(c.name, t.key, e.target.value)}
                            className="appearance-none w-full text-sm px-3 py-1.5 pr-8 rounded-lg"
                            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: assignment ? 'var(--text)' : 'var(--text-muted)' }}>
                            <option value="">Sin informe</option>
                            {availableOptions.filter(f => !f.otherPeriod).map(f => (
                              <option key={f.url} value={f.url}>{f.fileName}</option>
                            ))}
                            {availableOptions.some(f => f.otherPeriod) && (
                              <option disabled>── Otros periodos ──</option>
                            )}
                            {availableOptions.filter(f => f.otherPeriod).map(f => (
                              <option key={f.url} value={f.url}>{f.fileName}</option>
                            ))}
                          </select>
                          <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-40">
                            <ChevronDown size={13} />
                          </div>
                        </div>
                        {assignment && (
                          <a href={assignment.url} target="_blank" rel="noopener noreferrer"
                            className="text-xs hover:opacity-70 whitespace-nowrap"
                            style={{ color: t.color, textDecoration: 'none' }}>
                            Abrir ↗
                          </a>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main Admin View ──────────────────────────────────────────────────────────
const TABS = [
  { key: 'companies', label: 'Empresas' },
  { key: 'laners', label: 'LEINNers' },
  { key: 'audits', label: 'Auditorías' },
  { key: 'informes', label: 'Informes' },
  { key: 'snapshots', label: 'Snapshots' },
]

export default function Admin() {
  const [activeTab, setActiveTab] = useState('companies')

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>Administración</h1>

      <div className="inline-flex rounded-xl p-1" style={{ background: 'var(--surface-raised)', height: '44px' }}>
        {TABS.map(({ key, label }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className="px-5 py-2 rounded-lg text-sm transition-all"
            style={{
              background: activeTab === key ? 'var(--accent)' : 'transparent',
              color: activeTab === key ? '#132741' : 'var(--text-secondary)',
              fontWeight: activeTab === key ? 700 : 500,
            }}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'companies' && <CompaniesTab />}
      {activeTab === 'snapshots' && <SnapshotSchedulesTab />}
      {activeTab === 'laners' && <LanersTab />}
      {activeTab === 'audits' && <AuditsAdminTab onSaved={() => {}} />}
      {activeTab === 'informes' && <InformesTab />}
    </div>
  )
}
