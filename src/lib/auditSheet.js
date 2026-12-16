import { getSheetRange, colToIndex } from './sheets'
import { getAuditSheetConfig } from './db'

function normalizeResult(raw) {
  const v = (raw || '').trim().toLowerCase()
  if (v === 'apto') return 'apto'
  if (v.startsWith('apto cond')) return 'apto_condicionado'
  if (v === 'no apto') return 'no_apto'
  if (v === 'auditoría no realizada' || v === 'auditoria no realizada') return 'no_realizada'
  if (!v) return 'pendiente'
  return 'pendiente'
}

let _cache = null
const CACHE_TTL = 5 * 60 * 1000

// Audits base in Airtable (one record per company × round). When configured,
// it replaces the Google Sheet as the source of audit results.
const AT_TOKEN       = import.meta.env.VITE_AIRTABLE_TOKEN
const AT_AUDITS_BASE = import.meta.env.VITE_AIRTABLE_AUDITS_BASE_ID
const AT_AUDITS_TABLE = import.meta.env.VITE_AIRTABLE_AUDITS_TABLE_ID

const MONTHS = { ene: 'ene', feb: 'feb', mar: 'mar', abr: 'abr', may: 'may', jun: 'jun', jul: 'jul', ago: 'ago', sep: 'sep', oct: 'oct', nov: 'nov', dic: 'dic' }

const MONTH_BY_NUM = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

// "2026-12-01" (Airtable date) or "Dic 26" → "dic_2026"
function roundToPeriodKey(ronda) {
  const iso = /^(\d{4})-(\d{2})-\d{2}/.exec((ronda || '').trim())
  if (iso) return `${MONTH_BY_NUM[Number(iso[2]) - 1]}_${iso[1]}`
  const [m, y] = (ronda || '').trim().toLowerCase().split(/\s+/)
  if (!MONTHS[m] || !y) return null
  return `${m}_${y.length === 2 ? '20' + y : y}`
}

async function fetchAuditsFromAirtable() {
  const records = []
  let offset
  do {
    const params = 'pageSize=100' + (offset ? `&offset=${encodeURIComponent(offset)}` : '')
    const res = await fetch(`https://api.airtable.com/v0/${AT_AUDITS_BASE}/${AT_AUDITS_TABLE}?${params}`, {
      headers: { Authorization: `Bearer ${AT_TOKEN}` },
    })
    if (!res.ok) throw new Error(`Airtable error ${res.status}`)
    const page = await res.json()
    records.push(...page.records)
    offset = page.offset
  } while (offset)

  const result = {}
  for (const { fields } of records) {
    const linked = fields['TEAMCOMPANY (from Company)']
    const rawName = fields['Empresa'] || (Array.isArray(linked) ? linked[0] : linked) || ''
    const company = String(rawName).trim().toLowerCase()
    const period = roundToPeriodKey(fields['Ronda'])
    if (!company || !period) continue
    const entry = result[company] || (result[company] = { finanzas: {}, legal: {}, tech: {}, notes: {}, reports: { legal: {}, finanzas: {}, tech: {} } })
    // Keep a result already set for this round if a duplicate row leaves it empty
    for (const [key, field] of [['legal', 'Legal'], ['finanzas', 'Finanzas'], ['tech', 'Tech']]) {
      if (fields[field] || !entry[key][period]) entry[key][period] = normalizeResult(fields[field])
    }
    if (fields['Notas']) entry.notes[period] = fields['Notas']
    const legalUrl    = fields['Informe Legal']
    const finanzasUrl = fields['Informe Financiero'] || fields['Informe Finanzas']
    const techUrl     = fields['Informe Tech']
    if (legalUrl)    entry.reports.legal[period]    = legalUrl
    if (finanzasUrl) entry.reports.finanzas[period] = finanzasUrl
    if (techUrl)     entry.reports.tech[period]     = techUrl
  }
  return result
}

export async function fetchAuditSheetData(forceRefresh = false) {
  if (!forceRefresh && _cache && Date.now() - _cache.fetchedAt < CACHE_TTL) {
    return _cache.data
  }

  if (AT_TOKEN && AT_AUDITS_BASE && AT_AUDITS_TABLE) {
    const data = await fetchAuditsFromAirtable()
    _cache = { data, fetchedAt: Date.now() }
    return data
  }

  const config = await getAuditSheetConfig()
  if (!config?.sheets?.length) return {}

  const result = {}

  for (const sheet of config.sheets) {
    const { spreadsheet_id, tab_name, company_col, periods } = sheet
    if (!spreadsheet_id || !tab_name || !company_col) continue

    let rows
    try {
      rows = await getSheetRange(spreadsheet_id, tab_name)
    } catch {
      continue
    }

    const companyIdx = colToIndex(company_col)
    const dataRows = rows.slice(1)
    for (const row of dataRows) {
      const company = (row[companyIdx] || '').trim().toLowerCase()
      if (!company) continue
      if (!result[company]) result[company] = {}

      for (const { period_key, finanzas_col, legal_col, tech_col } of (periods || [])) {
        if (!period_key) continue
        if (!result[company].finanzas) result[company].finanzas = {}
        if (!result[company].legal) result[company].legal = {}
        if (!result[company].tech) result[company].tech = {}
        if (finanzas_col) result[company].finanzas[period_key] = normalizeResult(row[colToIndex(finanzas_col)])
        if (legal_col)    result[company].legal[period_key]    = normalizeResult(row[colToIndex(legal_col)])
        if (tech_col)     result[company].tech[period_key]     = normalizeResult(row[colToIndex(tech_col)])
      }
    }
  }

  _cache = { data: result, fetchedAt: Date.now() }
  return result
}

export function invalidateAuditCache() {
  _cache = null
}

export function getCompanyAudits(sheetData, companyName) {
  if (!sheetData || !companyName) return null
  const key = companyName.trim().toLowerCase()
  return sheetData[key] || null
}

const MONTH_ORDER = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 }

// Most recent round ("dic_2026" > "may_2026" …) with any result for this company.
export function latestAuditPeriod(companyData) {
  if (!companyData) return null
  const keys = new Set()
  for (const type of ['finanzas', 'legal', 'tech']) {
    for (const [k, v] of Object.entries(companyData[type] || {})) if (v) keys.add(k)
  }
  const score = k => { const [m, y] = k.split('_'); return Number(y) * 100 + (MONTH_ORDER[m] || 0) }
  return [...keys].sort((a, b) => score(b) - score(a))[0] || null
}

// Report link stored in Airtable (Informe Legal/Finanzas/Tech), if any.
export function auditReportUrl(sheetData, companyName, type, period) {
  return getCompanyAudits(sheetData, companyName)?.reports?.[type]?.[period] || null
}
