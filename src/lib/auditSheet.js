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

export async function fetchAuditSheetData(forceRefresh = false) {
  if (!forceRefresh && _cache && Date.now() - _cache.fetchedAt < CACHE_TTL) {
    return _cache.data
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
