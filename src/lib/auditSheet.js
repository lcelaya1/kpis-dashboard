import { getSheetRange } from './sheets'

const MIRROR_SHEET_ID = '1CADrceVi35QGf_IjiXuheddpkzpYGrsUy18_dtZ0ZBE'
const TAB = '25/26'

// Column indices in the mirror sheet (0-based)
const COL = {
  company: 2,   // EQUIPO
  legal_may25:     19,
  legal_nov25:     20,
  legal_may26:     21,
  finanzas_may25:  22,
  finanzas_nov25:  23,
  finanzas_may26:  24,
  tech_may25:      25,
  tech_nov25:      26,
  tech_may26:      27,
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

  const rows = await getSheetRange(MIRROR_SHEET_ID, TAB)
  const result = {}

  for (const row of rows.slice(1)) {
    const company = (row[COL.company] || '').trim().toLowerCase()
    if (!company) continue
    result[company] = {
      legal: {
        may_2025: normalizeResult(row[COL.legal_may25]),
        nov_2025: normalizeResult(row[COL.legal_nov25]),
        may_2026: normalizeResult(row[COL.legal_may26]),
      },
      finanzas: {
        may_2025: normalizeResult(row[COL.finanzas_may25]),
        nov_2025: normalizeResult(row[COL.finanzas_nov25]),
        may_2026: normalizeResult(row[COL.finanzas_may26]),
      },
      tech: {
        may_2025: normalizeResult(row[COL.tech_may25]),
        nov_2025: normalizeResult(row[COL.tech_nov25]),
        may_2026: normalizeResult(row[COL.tech_may26]),
      },
    }
  }

  _cache = { data: result, fetchedAt: Date.now() }
  return result
}

export function getCompanyAudits(sheetData, companyName) {
  if (!sheetData || !companyName) return null
  const key = companyName.trim().toLowerCase()
  return sheetData[key] || null
}
