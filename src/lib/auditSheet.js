import { getSheetRange } from './sheets'

const MIRROR_SHEET_ID = '1CADrceVi35QGf_IjiXuheddpkzpYGrsUy18_dtZ0ZBE'

// 25/26 tab — May 25 data (original column layout)
const TAB_OLD = '25/26'
const COL_OLD = {
  company:        2,   // EQUIPO
  legal_may25:    19,
  finanzas_may25: 22,
  tech_may25:     25,
}

// 25/26 FINAL tab — Nov 25 + May 26 data
const TAB_FINAL = '25/26 FINAL'
const COL_FINAL = {
  company:        0,  // A
  legal_nov25:    3,  // D
  legal_may26:    4,  // E
  finanzas_nov25: 6,  // G
  finanzas_may26: 7,  // H
  tech_nov25:     9,  // J
  tech_may26:     10, // K
}

function normalizeResult(raw) {
  const v = (raw || '').trim().toLowerCase()
  if (v === 'apto') return 'apto'
  if (v === 'no apto') return 'no_apto'
  if (v === 'auditoría no realizada' || v === 'auditoria no realizada') return 'no_realizada'
  if (!v) return 'pendiente'
  return 'pendiente'
}

// Simple in-memory cache: { data, fetchedAt }
let _cache = null
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

export async function fetchAuditSheetData(forceRefresh = false) {
  if (!forceRefresh && _cache && Date.now() - _cache.fetchedAt < CACHE_TTL) {
    return _cache.data
  }

  // Fetch both tabs in parallel
  const [rowsOld, rowsFinal] = await Promise.all([
    getSheetRange(MIRROR_SHEET_ID, TAB_OLD),
    getSheetRange(MIRROR_SHEET_ID, TAB_FINAL),
  ])

  const result = {}

  // May 25 from the old 25/26 tab
  for (const row of rowsOld.slice(1)) {
    const company = (row[COL_OLD.company] || '').trim().toLowerCase()
    if (!company) continue
    result[company] = {
      legal:    { may_2025: normalizeResult(row[COL_OLD.legal_may25]) },
      finanzas: { may_2025: normalizeResult(row[COL_OLD.finanzas_may25]) },
      tech:     { may_2025: normalizeResult(row[COL_OLD.tech_may25]) },
    }
  }

  // Nov 25 + May 26 from the 25/26 FINAL tab
  for (const row of rowsFinal.slice(1)) {
    const company = (row[COL_FINAL.company] || '').trim().toLowerCase()
    if (!company) continue
    if (!result[company]) {
      result[company] = {
        legal:    { may_2025: 'pendiente' },
        finanzas: { may_2025: 'pendiente' },
        tech:     { may_2025: 'pendiente' },
      }
    }
    result[company].legal.nov_2025    = normalizeResult(row[COL_FINAL.legal_nov25])
    result[company].legal.may_2026    = normalizeResult(row[COL_FINAL.legal_may26])
    result[company].finanzas.nov_2025 = normalizeResult(row[COL_FINAL.finanzas_nov25])
    result[company].finanzas.may_2026 = normalizeResult(row[COL_FINAL.finanzas_may26])
    result[company].tech.nov_2025     = normalizeResult(row[COL_FINAL.tech_nov25])
    result[company].tech.may_2026     = normalizeResult(row[COL_FINAL.tech_may26])
  }

  _cache = { data: result, fetchedAt: Date.now() }
  return result
}

export function getCompanyAudits(sheetData, companyName) {
  if (!sheetData || !companyName) return null
  const key = companyName.trim().toLowerCase()
  return sheetData[key] || null
}
