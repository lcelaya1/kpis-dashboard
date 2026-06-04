import { useState, useEffect } from 'react'
import { Lock, Trash2, Save, TestTube, Camera, ChevronDown, RefreshCw, UserX, UserCheck, AlertTriangle, Plus } from 'lucide-react'
import { db } from '../lib/firebase'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { deleteSnapshotSchedule, getCompanies, saveCompany, getLaners, addLaner, deactivateLaner, getAllAudits, saveSnapshotSchedule, upsertAudit, upsertSnapshot, getSnapshot, setSnapshotLocked, addManualEntries, updateExcludedLaners, updateLanerConfig } from '../lib/db'
import { fetchAllLeiners } from '../lib/airtable'
import { useCompanies } from '../hooks/useCompanies'
import { useSnapshotSchedules } from '../hooks/useSnapshotSchedules'
import { getSheetNames, getSheetRange, fetchCompanyLiveData } from '../lib/sheets'
import { ACTIVE_COHORT_YEAR, AUDIT_TYPES, AUDIT_LABELS, KPI_KEYS, KPI_LABELS, SEED_COMPANIES } from '../lib/constants'

const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || 'leinn2024'
const LAB_SHORT = { Barcelona: 'BCN', Madrid: 'MAD', Málaga: 'MLG' }
const SNAPSHOT_TAG_STYLES = {
  done: { background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' },
  overdue: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' },
  pending: { background: 'var(--surface)', color: '#92400E', border: '1px solid #FDE68A' },
}

const inputCls = "text-sm px-3 py-2 rounded-lg w-full outline-none"
const inputStyle = { background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }

function Input({ value, onChange, onBlur, placeholder, type = 'text', className = '', disabled = false }) {
  return <input type={type} value={value} onChange={onChange} onBlur={onBlur} placeholder={placeholder} disabled={disabled}
    className={`${inputCls} ${className}`} style={inputStyle} />
}
function Sel({ value, onChange, children, className = '' }) {
  return <select value={value} onChange={onChange}
    className={`${inputCls} ${className}`} style={inputStyle}>{children}</select>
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
    const hasDashboard = Boolean(company?.spreadsheet_id)
    const style = hasDashboard
      ? (isPastDue
        ? { background: '#FEE2E2', border: '1px solid #FECACA', color: '#991B1B' }
        : { background: '#FEF3C7', border: '1px solid #FDE68A', color: '#92400E' })
      : { background: '#FEE2E2', border: '1px solid #FECACA', color: '#991B1B' }
    const label = hasDashboard ? 'Snapshot pendiente' : 'Dashboard no vinculado'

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

  function addDraft() {
    const now = new Date()
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    const meta = buildSnapshotMeta(next)
    const id = `snapshot_${Date.now()}`
    setDrafts(current => [...current, {
      id,
      key: meta.key,
      label: meta.label,
      scheduledFor: toLocalInputValue(next),
    }])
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

  async function removeDraft(id) {
    setSavingIds(current => new Set(current).add(id))
    await deleteSnapshotSchedule(id)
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
          <h3 className="text-sm font-medium" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{title}</h3>
          {title === 'Programados' && <Btn onClick={addDraft}><Plus size={13} /> Añadir snapshot</Btn>}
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
                onClick={() => setConfirmDelete({ id: draft.id, label: buildSnapshotMeta(draft.scheduledFor).label })}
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
              <h3 className="text-lg" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>Eliminar snapshot</h3>
              <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
                ¿Seguro que quieres eliminar {confirmDelete.label}?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setConfirmDelete(null)}>Cancelar</Btn>
              <button
                onClick={async () => {
                  const id = confirmDelete.id
                  setConfirmDelete(null)
                  await removeDraft(id)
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
function CompaniesTab() {
  const { companies, reload } = useCompanies()
  const { snapshotTabs, scheduleMap } = useSnapshotSchedules()
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)

  function startEdit(c) {
    setEditing(c.id)
    setForm({ name: c.name, lab: c.lab, spreadsheet_id: c.spreadsheet_id || '' })
  }

  function extractSheetId(input) {
    const m = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
    return m ? m[1] : input.trim()
  }

  async function save() {
    setSaving(true)
    const currentCompany = companies.find(c => c.id === editing)
    const defaultCompany = SEED_COMPANIES.find(c => c.name.toLowerCase() === form.name.toLowerCase())
    const payload = {
      name: form.name,
      lab: form.lab,
      spreadsheet_id: form.spreadsheet_id ? extractSheetId(form.spreadsheet_id) : null,
      data_mode: currentCompany?.data_mode || defaultCompany?.data_mode || 'auto',
      sheet_config: currentCompany?.sheet_config || defaultCompany?.sheet_config || null,
      color: currentCompany?.color || defaultCompany?.color || null,
      active: currentCompany?.active ?? true,
    }
    await saveCompany(editing, payload)
    setSaving(false); setEditing(null); reload()
  }

  const list = companies

  return (
    <div className="space-y-3">
      {list.map(company => (
        <div key={company.id} className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between px-4 py-3 cursor-pointer" style={{ background: 'var(--surface)' }}
            onClick={() => editing === company.id ? setEditing(null) : startEdit(company)}>
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{company.name}</span>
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
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--text-muted)' }}>Google Sheets (URL o ID)</label>
                <Input value={form.spreadsheet_id} onChange={e => setForm({ ...form, spreadsheet_id: e.target.value })} placeholder="https://docs.google.com/spreadsheets/d/..." />
              </div>
              <div className="flex gap-2 pt-1">
                <Btn onClick={save} disabled={saving}><Save size={13} />{saving ? 'Guardando...' : 'Guardar'}</Btn>
                <Btn variant="ghost" onClick={() => setEditing(null)}>Cancelar</Btn>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ─── LEINNers Tab ───────────────────────────────────────────────────────────────
function autoMatch(airtableName, firstName, sheetNames) {
  if (!firstName || !sheetNames?.length) return ''
  const fn = firstName.toLowerCase()
  if (!fn) return ''
  const exact = sheetNames.find(s => s && s.toLowerCase() === fn)
  if (exact) return exact
  const partial = sheetNames.find(s => s && (s.toLowerCase().includes(fn) || fn.includes(s.toLowerCase())))
  return partial || ''
}

function LanersTab() {
  const { companies, reload: reloadCompanies } = useCompanies()
  const [selectedCompanyId, setSelectedCompanyId] = useState('')
  const [airtableLeiners, setAirtableLeiners] = useState([]) // all from airtable
  const [sheetNames, setSheetNames] = useState([])           // names found in sheet
  const [nameMap, setNameMap] = useState({})                 // airtableFullName → sheetName
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saveMessage, setSaveMessage] = useState(null)
  const [monetaryIncluded, setMonetaryIncluded] = useState(new Set()) // unlinked names that still count Fact/Benef

  const company = companies.find(c => c.id === selectedCompanyId)

  // Filter Airtable leiners to this company (case-insensitive)
  const companyLeiners = airtableLeiners.filter(l =>
    l.company && l.company.toLowerCase() === (company?.name || '').toLowerCase()
  )
  const active = companyLeiners

  async function load() {
    if (!company) return
    setLoading(true); setError(null); setSaveMessage(null)
    try {
      const [atRecords, sheetResult] = await Promise.all([
        fetchAllLeiners(),
        fetchCompanyLiveData({ ...company, excluded_laners: [] }),
      ])
      setAirtableLeiners(atRecords)
      const sNames = (sheetResult?.laners || []).map(l => l.name)
      setSheetNames(sNames)

      // Build initial name map: use saved map, fill gaps with auto-match
      const saved = company.laner_name_map || {}
      const initial = {}
      atRecords
        .filter(l => l.company.toLowerCase() === company.name.toLowerCase())
        .forEach(l => {
          initial[l.fullName] = saved[l.fullName] ?? autoMatch(l.fullName, l.firstName, sNames)
        })
      setNameMap(initial)

      // Load monetary included: unlinked names that still count Facturación/Beneficio
      const monetaryExcluded = new Set((company.monetary_excluded_laners || []).filter(Boolean))
      const actExcluded = (company.excluded_laners || []).filter(Boolean)
      setMonetaryIncluded(new Set(actExcluded.filter(n => !monetaryExcluded.has(n))))
    } catch (e) { setError(e.message) }
    setLoading(false)
  }

  useEffect(() => { if (company) load() }, [selectedCompanyId])

  function setMap(fullName, sheetName) {
    setNameMap(m => ({ ...m, [fullName]: sheetName }))
  }

  async function save() {
    setSaving(true)
    setError(null)
    setSaveMessage(null)
    const mappedSheetNames = new Set(Object.values(nameMap).filter(Boolean))
    const excluded = sheetNames.filter(n => !mappedSheetNames.has(n))
    // monetaryExcluded = unlinked names where user did NOT toggle "count monetary"
    const monetaryExcluded = excluded.filter(n => !monetaryIncluded.has(n))
    try {
      await updateLanerConfig(selectedCompanyId, {
        excludedLaners: excluded,
        monetaryExcludedLaners: monetaryExcluded,
        nameMap,
      })
      await reloadCompanies()
      setSaveMessage('Configuración guardada. Para ver el cambio en KPIs, abre la empresa y pulsa Actualizar.')
    } catch (e) {
      setError(e.message)
    }
    setSaving(false)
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
        <div className="space-y-6">
          {/* Header row */}
          <div className="grid grid-cols-2 gap-4 text-xs font-medium px-1" style={{ color: 'var(--text-muted)' }}>
            <span>Nombre en Airtable</span>
            <span>Nombre en la hoja KPI</span>
          </div>

          {/* Active leiners */}
          {active.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>LEINNers 3º ({active.length})</p>
              {active.map(l => (
                <div key={l.id} className="grid grid-cols-2 gap-4 items-center px-4 py-2.5 rounded-lg"
                  style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div className="flex items-center gap-2">
                    <UserCheck size={13} style={{ color: '#16a34a' }} />
                    <div>
                      <span className="text-sm" style={{ color: 'var(--text)' }}>{l.fullName}</span>
                      <span className="text-xs ml-2" style={{ color: 'var(--text-muted)' }}>{l.lab}</span>
                    </div>
                  </div>
                  <Sel value={nameMap[l.fullName] || ''} onChange={e => setMap(l.fullName, e.target.value)}>
                    <option value="">Sin vincular</option>
                    {sheetNames.map(n => <option key={n} value={n}>{n}</option>)}
                  </Sel>
                </div>
              ))}
            </div>
          )}

          {/* Unlinked sheet names: excluded from LPs/BPs/OBVs always, toggle Fact/Benef */}
          {(() => {
            const mapped = new Set(Object.values(nameMap).filter(Boolean))
            const unlinked = sheetNames.filter(n => !mapped.has(n))
            if (!unlinked.length) return null
            return (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium" style={{ color: '#92400E' }}>
                    No vinculados a 3º ({unlinked.length})
                  </p>
                  <span className="text-xs px-2 py-0.5 rounded" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
                    LPs/BPs/OBVs nunca cuentan
                  </span>
                </div>
                {unlinked.map(n => (
                  <div key={n} className="flex items-center justify-between px-4 py-2.5 rounded-lg"
                    style={{ background: 'var(--surface-raised)', border: '1px dashed var(--border)' }}>
                    <div className="flex items-center gap-2">
                      <UserX size={13} style={{ color: '#B45309' }} />
                      <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{n}</span>
                    </div>
                    <button onClick={() => setMonetaryIncluded(prev => {
                      const next = new Set(prev)
                      next.has(n) ? next.delete(n) : next.add(n)
                      return next
                    })}
                      className="text-xs px-3 py-1 rounded-lg transition-colors"
                      style={monetaryIncluded.has(n)
                        ? { background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC' }
                        : { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                      {monetaryIncluded.has(n) ? '✓ Cuenta Facturación/Beneficio' : 'No cuenta nada'}
                    </button>
                  </div>
                ))}
              </div>
            )
          })()}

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
            <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>KPIs empresa</h3>
            <KpiInputs entry={companyEntry} setEntry={setCompanyEntry} />
          </div>
          {laners.map(l => (
            <div key={l.id} className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>{l.name}</h3>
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
function AuditsAdminTab() {
  const { companies } = useCompanies()
  const [audits, setAudits] = useState([])

  useEffect(() => { getAllAudits().then(setAudits) }, [])

  const auditMap = {}
  for (const a of audits) {
    if (!auditMap[a.company_id]) auditMap[a.company_id] = {}
    auditMap[a.company_id][a.audit_type] = a
  }

  async function change(company_id, type, result) {
    await upsertAudit(company_id, type, result)
    getAllAudits().then(setAudits)
  }

  return (
    <div className="space-y-3">
      {companies.map(c => (
        <div key={c.id} className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <p className="text-sm font-medium mb-3" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>
            {c.name} <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>{c.lab}</span>
          </p>
          <div className="grid grid-cols-3 gap-3">
            {AUDIT_TYPES.map(t => (
              <div key={t}>
                <p className="text-xs mb-1.5" style={{ color: 'var(--text-muted)' }}>{AUDIT_LABELS[t]}</p>
                <Sel value={auditMap[c.id]?.[t]?.result || 'pendiente'} onChange={e => change(c.id, t, e.target.value)}>
                  <option value="pendiente">Pendiente</option>
                  <option value="apto">Apto</option>
                  <option value="no_apto">No apto</option>
                </Sel>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Main Admin View ──────────────────────────────────────────────────────────
const TABS = [
  { key: 'companies', label: 'Empresas' },
  { key: 'laners', label: 'LEINNers' },
  { key: 'audits', label: 'Auditorías' },
  { key: 'snapshots', label: 'Snapshots' },
]

export default function Admin() {
  const [authenticated, setAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [activeTab, setActiveTab] = useState('companies')

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <div className="rounded-2xl p-8 w-full max-w-sm space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 8px 24px rgba(0,0,0,0.06)' }}>
          <div className="flex items-center gap-2 font-medium" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>
            <Lock size={16} style={{ color: 'var(--text-secondary)' }} />
            Acceso Admin
          </div>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && password === ADMIN_PASSWORD && setAuthenticated(true)}
            placeholder="Contraseña"
            className="w-full text-sm px-3 py-2.5 rounded-xl outline-none"
            style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }} />
          <button onClick={() => password === ADMIN_PASSWORD ? setAuthenticated(true) : alert('Contraseña incorrecta')}
            className="w-full py-2.5 rounded-xl text-sm font-medium hover:opacity-80"
            style={{ background: 'var(--text)', color: '#fff' }}>
            Entrar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
      <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>Administración</h1>

      <div className="flex gap-0.5 p-1 rounded-xl w-fit" style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)' }}>
        {TABS.map(({ key, label }) => (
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

      {activeTab === 'companies' && <CompaniesTab />}
      {activeTab === 'snapshots' && <SnapshotSchedulesTab />}
      {activeTab === 'laners' && <LanersTab />}
      {activeTab === 'audits' && <AuditsAdminTab />}
    </div>
  )
}
