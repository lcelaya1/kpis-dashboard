import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { fetchHoldedTotals } from '../../src/lib/holded.js'

// ── Firebase Admin init ──────────────────────────────────────────────────────
function getDb() {
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
      }),
    })
  }
  return getFirestore()
}

// ── Google Sheets helpers ────────────────────────────────────────────────────
const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets'
const SHEETS_KEY = process.env.GOOGLE_SHEETS_API_KEY || process.env.VITE_GOOGLE_SHEETS_API_KEY

const INDIVIDUAL_TARGETS = { facturacion: 15000, beneficio: 6000, lps: 18, bps: 66, obvs: 150 }
const KPI_KEYS = ['facturacion', 'beneficio', 'lps', 'bps', 'obvs']

function parseSpanishNumber(str) {
  if (!str || str === '-' || str.trim() === '') return 0
  const clean = str.replace(/[€\s]/g, '')
  const lastDot = clean.lastIndexOf('.')
  const lastComma = clean.lastIndexOf(',')
  if (lastDot > lastComma) return parseFloat(clean.replace(/,/g, '')) || 0
  return parseFloat(clean.replace(/\./g, '').replace(',', '.')) || 0
}

function colToIndex(col) {
  const upper = (col || '').toUpperCase()
  let result = 0
  for (let i = 0; i < upper.length; i++) result = result * 26 + (upper.charCodeAt(i) - 64)
  return result - 1
}

async function getSheetRange(spreadsheetId, sheetName) {
  const encoded = encodeURIComponent(sheetName)
  const res = await fetch(`${SHEETS_BASE}/${spreadsheetId}/values/${encoded}?key=${SHEETS_KEY}`)
  if (!res.ok) return []
  const data = await res.json()
  return data.values || []
}

function applyIndividualTargets(kpis) {
  return Object.fromEntries(
    Object.entries(kpis).map(([key, kpi]) => {
      const target = INDIVIDUAL_TARGETS[key] || 0
      return [key, { value: kpi?.value || 0, target, pct: target ? Math.round(((kpi?.value || 0) / target) * 100) : 0 }]
    })
  )
}

function applyTargets(kpis, lanerCount) {
  if (!kpis || lanerCount === 0) return kpis
  return Object.fromEntries(
    KPI_KEYS.map(k => {
      const target = (INDIVIDUAL_TARGETS[k] || 0) * lanerCount
      const value = kpis[k]?.value || 0
      return [k, { value, target, pct: target ? Math.round((value / target) * 100) : 0 }]
    })
  )
}

async function parseMappedSheets(sheetsConfig) {
  const lanerMap = {}
  for (const cfg of (sheetsConfig || [])) {
    if (!cfg.spreadsheet_id || !cfg.sheet_name) continue
    if (!cfg.name_col) continue
    let rows
    try { rows = await getSheetRange(cfg.spreadsheet_id, cfg.sheet_name) } catch { continue }
    if (!rows?.length) continue
    const nameIdx = colToIndex(cfg.name_col)
    const colMap = { facturacion: 'facturacion_col', beneficio: 'beneficio_col', lps: 'lps_col', bps: 'bps_col', obvs: 'obvs_col' }
    const kpiIdx = Object.fromEntries(KPI_KEYS.map(k => [k, cfg[colMap[k]] ? colToIndex(cfg[colMap[k]]) : -1]))
    const startRow = Math.max(0, (cfg.name_row || cfg.first_data_row || 2) - 1)
    const firstRow = cfg.name_row || cfg.first_data_row || 2
    const endRow = (cfg.last_data_row && cfg.last_data_row > firstRow) ? cfg.last_data_row - 1 : rows.length - 1
    for (let i = startRow; i <= Math.min(endRow, rows.length - 1); i++) {
      const row = rows[i]
      if (!row || row.length <= nameIdx) continue
      const name = (row[nameIdx] || '').toString().trim()
      if (!name) continue
      if (!lanerMap[name]) lanerMap[name] = { facturacion: 0, beneficio: 0, lps: 0, bps: 0, obvs: 0 }
      for (const k of KPI_KEYS) {
        const idx = kpiIdx[k]
        if (idx >= 0 && idx < row.length) lanerMap[name][k] += parseSpanishNumber(row[idx] || '')
      }
    }
  }
  const laners = Object.entries(lanerMap).map(([name, kpis]) => ({
    name,
    ...Object.fromEntries(KPI_KEYS.map(k => {
      const t = INDIVIDUAL_TARGETS[k] || 0
      return [k, { value: kpis[k], target: t, pct: t ? Math.round((kpis[k] / t) * 100) : 0 }]
    }))
  }))
  const lanerCount = laners.length
  const company = Object.fromEntries(KPI_KEYS.map(k => {
    const total = laners.reduce((sum, l) => sum + (l[k]?.value || 0), 0)
    const target = (INDIVIDUAL_TARGETS[k] || 0) * lanerCount
    return [k, { value: total, target, pct: target ? Math.round((total / target) * 100) : 0 }]
  }))
  return { company, laners }
}

async function parseGeneralSheet(spreadsheetId) {
  const rows = await getSheetRange(spreadsheetId, 'GENERAL')
  if (!rows?.length) return null
  function parseKPIGroup(row, startCol) {
    return { value: parseSpanishNumber(row[startCol] || ''), target: parseSpanishNumber(row[startCol + 4] || ''), pct: parseSpanishNumber(row[startCol + 5] || '') }
  }
  function parseRow(row) {
    if (!row) return null
    return { lps: parseKPIGroup(row, 4), bps: parseKPIGroup(row, 11), obvs: parseKPIGroup(row, 18), beneficio: parseKPIGroup(row, 25), facturacion: parseKPIGroup(row, 31) }
  }
  let individualIdx = rows.findIndex(r => r[1] && r[1].toString().toUpperCase().includes('INDIVIDUAL'))
  const laners = []
  if (individualIdx >= 0) {
    const SKIP = ['EQUIPO', 'INDIVIDUAL', 'OBJETIVO', 'TENEMOS', 'LPS', 'LPs', 'BOOK']
    for (let i = individualIdx + 3; i < rows.length; i++) {
      const row = rows[i]
      if (!row) continue
      const name = (row[1] || '').toString().trim()
      if (!name) continue
      if (SKIP.some(s => name.toUpperCase().includes(s.toUpperCase()))) continue
      const hasData = parseSpanishNumber(row[4] || '') > 0 || parseSpanishNumber(row[11] || '') > 0
      if (!hasData) continue
      if (laners.find(l => l.name === name)) continue
      const parsed = parseRow(row)
      if (parsed) laners.push({ name, ...parsed })
    }
  }
  const lanerCount = laners.length
  const company = Object.fromEntries(KPI_KEYS.map(k => {
    const total = laners.reduce((sum, l) => sum + (l[k]?.value || 0), 0)
    const target = (INDIVIDUAL_TARGETS[k] || 0) * lanerCount
    return [k, { value: total, target, pct: target > 0 ? Math.round((total / target) * 100) : 0 }]
  }))
  return { company, laners: laners.map(l => ({ name: l.name, ...applyIndividualTargets({ facturacion: l.facturacion, beneficio: l.beneficio, lps: l.lps, bps: l.bps, obvs: l.obvs }) })) }
}

async function fetchTrackerData(company) {
  try {
    if (company.sheets_config?.length > 0) return await parseMappedSheets(company.sheets_config)
    if (company.data_mode === 'auto' && company.spreadsheet_id) return await parseGeneralSheet(company.spreadsheet_id)
    return null
  } catch {
    return null
  }
}

// Same rule as the app: company facturación / beneficio from the LEINN vs Holded sheet when readable.
async function fetchCompanyData(company) {
  const live = await fetchTrackerData(company)
  if (!live?.company) return live
  const holded = await fetchHoldedTotals(company.name, SHEETS_KEY)
  if (!holded) return live
  const n = live.laners?.length || 0
  const kpi = (value, key) => {
    const target = INDIVIDUAL_TARGETS[key] * n
    return { value, target, pct: target > 0 ? Math.round((value / target) * 100) : 0 }
  }
  return {
    ...live,
    company: { ...live.company, facturacion: kpi(holded.facturacion, 'facturacion'), beneficio: kpi(holded.beneficio, 'beneficio') },
  }
}

// ── Cron handler ─────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  // Verify this is called by Vercel Cron (or manually with the right header)
  const authHeader = req.headers.authorization
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const db = getDb()
  const now = new Date()

  // Find all due schedules (filter client-side — scheduled_for is stored as string)
  const schedulesSnap = await db.collection('snapshot_schedules').get()

  const due = schedulesSnap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(s => !s.completed_at && new Date(s.scheduled_for) <= now)

  if (due.length === 0) {
    return res.json({ ok: true, captured: 0, message: 'No pending snapshots' })
  }

  // Get all companies once
  const companiesSnap = await db.collection('companies').get()
  const companies = companiesSnap.docs.map(d => ({ id: d.id, ...d.data() }))

  const results = []

  for (const schedule of due) {
    const label = schedule.label || schedule.key
    let captured = 0

    for (const company of companies) {
      try {
        const live = await fetchCompanyData(company)
        if (!live) continue

        const docId = `${company.id}_${schedule.key}`
        await db.collection('kpi_snapshots').doc(docId).set({
          company_id: company.id,
          snapshot_label: schedule.key,
          snapshot_date: now.toISOString().split('T')[0],
          company_kpis: live.company || null,
          laners_kpis: live.laners || [],
          source_mode: company.data_mode || 'auto',
          created_at: FieldValue.serverTimestamp(),
          locked: false,
        }, { merge: false })

        captured++
      } catch (e) {
        console.error(`Failed snapshot for ${company.name}:`, e.message)
      }
    }

    // Mark schedule as completed
    await db.collection('snapshot_schedules').doc(schedule.id).update({
      completed_at: FieldValue.serverTimestamp(),
      companies_captured: captured,
    })

    results.push({ schedule: label, captured })
  }

  return res.json({ ok: true, results })
}
