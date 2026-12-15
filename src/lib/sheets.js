// Google Sheets — direct REST API calls using a public API key.
// Works with any sheet set to "Anyone with the link can view".
// No service account, no serverless functions needed.
import { getManualEntries } from './db'
import { INDIVIDUAL_TARGETS } from './constants'
import { fetchHoldedTotals } from './holded'

// Recompute targets and pct for a KPI object using individual × leinner count
function withTarget(kpiObj, key, lanerCount) {
  const target = INDIVIDUAL_TARGETS[key] * lanerCount
  const pct = target > 0 ? Math.round((kpiObj.value / target) * 100) : 0
  return { value: kpiObj.value, target, pct }
}

// Apply correct targets to all KPIs based on leinner count
function applyTargets(kpis, lanerCount) {
  if (!kpis || lanerCount === 0) return kpis
  return {
    facturacion: withTarget(kpis.facturacion, 'facturacion', lanerCount),
    beneficio:   withTarget(kpis.beneficio,   'beneficio',   lanerCount),
    lps:         withTarget(kpis.lps,         'lps',         lanerCount),
    bps:         withTarget(kpis.bps,         'bps',         lanerCount),
    obvs:        withTarget(kpis.obvs,        'obvs',        lanerCount),
  }
}

// Apply individual targets to each leinner's KPIs
function applyIndividualTargets(kpis) {
  if (!kpis) return kpis
  return Object.fromEntries(
    Object.entries(kpis).map(([key, kpi]) => {
      if (!INDIVIDUAL_TARGETS[key]) return [key, kpi]
      const target = INDIVIDUAL_TARGETS[key]
      return [key, { value: kpi.value, target, pct: target > 0 ? Math.round((kpi.value / target) * 100) : 0 }]
    })
  )
}

const API_KEY = import.meta.env.VITE_GOOGLE_SHEETS_API_KEY || ''
const BASE = 'https://sheets.googleapis.com/v4/spreadsheets'

export function parseSpanishNumber(str) {
  if (!str || str === '-' || str === '- €' || str === '- ' || str.trim() === '') return 0
  const clean = str.replace(/[€\s]/g, '')
  const lastDot   = clean.lastIndexOf('.')
  const lastComma = clean.lastIndexOf(',')
  if (lastDot > lastComma) {
    // American format: 1,234.56 — remove commas, keep dot
    return parseFloat(clean.replace(/,/g, '')) || 0
  } else {
    // Spanish format: 1.234,56 — remove dots, replace comma with dot
    return parseFloat(clean.replace(/\./g, '').replace(',', '.')) || 0
  }
}

function normName(str) {
  return (str || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
}

export function colToIndex(col) {
  const upper = col.toUpperCase()
  let result = 0
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64)
  }
  return result - 1
}

export async function getSheetNames(spreadsheetId) {
  if (!API_KEY) throw new Error('VITE_GOOGLE_SHEETS_API_KEY no configurada')
  const res = await fetch(`${BASE}/${spreadsheetId}?fields=sheets.properties&key=${API_KEY}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error?.message || `Error ${res.status}`)
  }
  const data = await res.json()
  return (data.sheets || []).map(s => s.properties.title)
}

// Returns [{title, sheetId}] — sheetId is the numeric gid needed for embed URLs
export async function getSheets(spreadsheetId) {
  if (!API_KEY) throw new Error('VITE_GOOGLE_SHEETS_API_KEY no configurada')
  const res = await fetch(`${BASE}/${spreadsheetId}?fields=sheets.properties&key=${API_KEY}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error?.message || `Error ${res.status}`)
  }
  const data = await res.json()
  return (data.sheets || []).map(s => ({ title: s.properties.title, id: s.properties.sheetId }))
}

// Parse multiple sheets with visual column mapping and merge laners by name
export async function parseMappedSheets(sheetsConfig) {
  const lanerMap = {}
  const companyTotals = { facturacion: 0, beneficio: 0, lps: 0, bps: 0, obvs: 0 }
  let hasCompanyTotal = false
  const KPI_KEYS = ['facturacion', 'beneficio', 'lps', 'bps', 'obvs']
  const colMap = {
    facturacion: 'facturacion_col',
    beneficio: 'beneficio_col',
    lps: 'lps_col',
    bps: 'bps_col',
    obvs: 'obvs_col',
  }

  for (const cfg of (sheetsConfig || [])) {
    if (!cfg.spreadsheet_id || !cfg.sheet_name) continue

    // ── Company-total mode: single row of totals, divide among all leiners later ──
    if (cfg.is_company_total) {
      hasCompanyTotal = true
      let rows
      try { rows = await getSheetRange(cfg.spreadsheet_id, cfg.sheet_name) }
      catch { continue }
      if (!rows?.length) continue
      const dataRowIdx = Math.max(0, (cfg.first_data_row || 2) - 1)
      const row = rows[dataRowIdx]
      if (!row) continue
      const kpiIdx = Object.fromEntries(
        KPI_KEYS.map(k => [k, cfg[colMap[k]] ? colToIndex(cfg[colMap[k]]) : -1])
      )
      for (const k of KPI_KEYS) {
        const idx = kpiIdx[k]
        if (idx >= 0 && idx < row.length) {
          companyTotals[k] += parseSpanishNumber(row[idx] || '')
        }
      }
      continue
    }

    if (!cfg.name_col) continue
    let rows
    try { rows = await getSheetRange(cfg.spreadsheet_id, cfg.sheet_name) }
    catch { continue }
    if (!rows?.length) continue

    const nameIdx = colToIndex(cfg.name_col)
    const kpiIdx = Object.fromEntries(
      KPI_KEYS.map(k => [k, cfg[colMap[k]] ? colToIndex(cfg[colMap[k]]) : -1])
    )
    // first_data_row is min of all assigned KPI rows (set by cell picker)
    const startRow = Math.max(0, (cfg.name_row || cfg.first_data_row || 2) - 1)
    // Use last_data_row only when it's a real range (drag, not just a click on one cell)
    const firstRow = cfg.name_row || cfg.first_data_row || 2
    const endRow = (cfg.last_data_row && cfg.last_data_row > firstRow)
      ? cfg.last_data_row - 1
      : rows.length - 1

    for (let i = startRow; i <= Math.min(endRow, rows.length - 1); i++) {
      const row = rows[i]
      if (!row || row.length <= nameIdx) continue
      const name = (row[nameIdx] || '').toString().trim()
      if (!name) continue
      if (!lanerMap[name]) lanerMap[name] = { facturacion: 0, beneficio: 0, lps: 0, bps: 0, obvs: 0 }
      for (const k of KPI_KEYS) {
        const idx = kpiIdx[k]
        if (idx >= 0 && idx < row.length) {
          lanerMap[name][k] += parseSpanishNumber(row[idx] || '')
        }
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

  return { company, laners, companyTotals: hasCompanyTotal ? companyTotals : null }
}

export async function getSheetRange(spreadsheetId, sheetName, range) {
  if (!API_KEY) throw new Error('VITE_GOOGLE_SHEETS_API_KEY no configurada')
  const fullRange = range ? `${sheetName}!${range}` : sheetName
  const encoded = encodeURIComponent(fullRange)
  const res = await fetch(`${BASE}/${spreadsheetId}/values/${encoded}?key=${API_KEY}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error?.message || `Error ${res.status}`)
  }
  const data = await res.json()
  return data.values || []
}

export async function parseGeneralSheet(spreadsheetId) {
  const rows = await getSheetRange(spreadsheetId, 'GENERAL')
  if (!rows || rows.length === 0) return null

  // Column layout (0-indexed):
  // LPs: c4=value, c8=target, c9=%
  // BPs: c11=value, c15=target, c16=%
  // OBVs: c18=value, c22=target, c23=%
  // Beneficio: c25=value, c29=target, c30=%
  // Facturación: c31=value, c35=target, c36=%
  function parseKPIGroup(row, startCol) {
    return {
      value: parseSpanishNumber(row[startCol] || ''),
      target: parseSpanishNumber(row[startCol + 4] || ''),
      pct: parseSpanishNumber(row[startCol + 5] || ''),
    }
  }

  function parseRow(row) {
    if (!row) return null
    return {
      lps:        parseKPIGroup(row, 4),
      bps:        parseKPIGroup(row, 11),
      obvs:       parseKPIGroup(row, 18),
      beneficio:  parseKPIGroup(row, 25),
      facturacion: parseKPIGroup(row, 31),
    }
  }

  // Find INDIVIDUAL section header — laner rows start 3 rows below it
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
      const hasData = parseSpanishNumber(row[4] || '') > 0 || parseSpanishNumber(row[11] || '') > 0 || parseSpanishNumber(row[18] || '') > 0 || parseSpanishNumber(row[31] || '') > 0 || parseSpanishNumber(row[25] || '') > 0
      if (!hasData) continue
      if (laners.find(l => l.name === name)) continue
      laners.push({ name, ...parseRow(row) })
    }
  }

  // Company KPIs = sum of individual values, target = individual target × laner count
  const lanerCount = laners.length
  const KPI_KEYS = ['facturacion', 'beneficio', 'lps', 'bps', 'obvs']
  const companyKpis = Object.fromEntries(KPI_KEYS.map(k => {
    const total = laners.reduce((sum, l) => sum + (l[k]?.value || 0), 0)
    const indTarget = INDIVIDUAL_TARGETS[k] || 0
    const target = indTarget * lanerCount
    return [k, { value: total, target, pct: target > 0 ? Math.round((total / target) * 100) : 0 }]
  }))

  return {
    company: companyKpis,
    laners: laners.map(l => ({ name: l.name, ...applyIndividualTargets({ facturacion: l.facturacion, beneficio: l.beneficio, lps: l.lps, bps: l.bps, obvs: l.obvs }) })),
  }
}

export async function parseMappedSheet(spreadsheetId, config) {
  const rows = await getSheetRange(spreadsheetId, config.summary_sheet)
  if (!rows || rows.length === 0) return null

  const nameColIdx = colToIndex(config.laner_name_col || 'B')
  const kpiCols = config.kpi_columns || {}
  const targets = config.targets || {}
  const monetaryConfig = config.monetary_sheet_config || null

  function getCell(row, colLetter) {
    if (!colLetter) return ''
    return row[colToIndex(colLetter)] || ''
  }

  function buildKpi(rawValue, targetKey) {
    const value = parseSpanishNumber(rawValue)
    const target = targets[targetKey] || 0
    const pct = target > 0 ? Math.round((value / target) * 100) : 0
    return { value, target, pct }
  }

  const dataRows = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const name = (row[nameColIdx] || '').toString().trim()
    if (name && !name.toLowerCase().includes('nombre') && !name.toLowerCase().includes('laner')) {
      dataRows.push({ row, name })
    }
  }

  let companyRow = null
  const laners = []

  if (config.company_row === 'last' && dataRows.length > 0) {
    companyRow = dataRows[dataRows.length - 1].row
    for (let i = 0; i < dataRows.length - 1; i++) {
      const { row, name } = dataRows[i]
      laners.push({
        name,
        facturacion: buildKpi(getCell(row, kpiCols.facturacion_value), 'facturacion'),
        beneficio: buildKpi(getCell(row, kpiCols.beneficio_value), 'beneficio'),
        lps: buildKpi(getCell(row, kpiCols.lps_value), 'lps'),
        bps: buildKpi(getCell(row, kpiCols.bps_value), 'bps'),
        obvs: buildKpi(getCell(row, kpiCols.obvs_value), 'obvs'),
      })
    }
  } else {
    for (const { row, name } of dataRows) {
      laners.push({
        name,
        facturacion: buildKpi(getCell(row, kpiCols.facturacion_value), 'facturacion'),
        beneficio: buildKpi(getCell(row, kpiCols.beneficio_value), 'beneficio'),
        lps: buildKpi(getCell(row, kpiCols.lps_value), 'lps'),
        bps: buildKpi(getCell(row, kpiCols.bps_value), 'bps'),
        obvs: buildKpi(getCell(row, kpiCols.obvs_value), 'obvs'),
      })
    }
  }

  function sumKpi(key) {
    const total = laners.reduce((acc, l) => acc + (l[key]?.value || 0), 0)
    const target = targets[key] || 0
    return { value: total, target, pct: target > 0 ? Math.round((total / target) * 100) : 0 }
  }

  const company = companyRow
    ? {
        facturacion: buildKpi(getCell(companyRow, kpiCols.facturacion_value), 'facturacion'),
        beneficio: buildKpi(getCell(companyRow, kpiCols.beneficio_value), 'beneficio'),
        lps: buildKpi(getCell(companyRow, kpiCols.lps_value), 'lps'),
        bps: buildKpi(getCell(companyRow, kpiCols.bps_value), 'bps'),
        obvs: buildKpi(getCell(companyRow, kpiCols.obvs_value), 'obvs'),
      }
    : { facturacion: sumKpi('facturacion'), beneficio: sumKpi('beneficio'), lps: sumKpi('lps'), bps: sumKpi('bps'), obvs: sumKpi('obvs') }

  // Apply targets: company = individual × leinner count, each leinner = individual target
  const lanerCount = laners.length
  let result = {
    company: applyTargets(company, lanerCount),
    laners: laners.map(l => ({ name: l.name, ...applyIndividualTargets({ facturacion: l.facturacion, beneficio: l.beneficio, lps: l.lps, bps: l.bps, obvs: l.obvs }) })),
  }

  if (monetaryConfig?.sheet_name) {
    // Fetch the whole sheet for monetary KPIs so name/value columns can live in
    // different parts of the dashboard without breaking absolute column letters.
    const monetaryRows = await getSheetRange(spreadsheetId, monetaryConfig.sheet_name)
    const monetaryNameIdx = colToIndex(monetaryConfig.laner_name_col || 'A')
    const monetaryFactIdx = colToIndex(monetaryConfig.facturacion_col || 'B')
    const monetaryBenIdx = colToIndex(monetaryConfig.beneficio_col || 'C')
    const startRow = Math.max((monetaryConfig.data_start_row || 2) - 1, 0)

    const monetaryMap = new Map()
    for (let i = startRow; i < monetaryRows.length; i++) {
      const row = monetaryRows[i]
      const name = (row?.[monetaryNameIdx] || '').toString().trim()
      if (!name) continue
      monetaryMap.set(name.toLowerCase(), {
        facturacion: buildKpi(row?.[monetaryFactIdx], 'facturacion'),
        beneficio: buildKpi(row?.[monetaryBenIdx], 'beneficio'),
      })
    }

    const patchedLaners = result.laners.map(laner => {
      const monetary = monetaryMap.get(laner.name.toLowerCase())
      if (!monetary) return laner
      return {
        ...laner,
        facturacion: { ...monetary.facturacion, target: INDIVIDUAL_TARGETS.facturacion, pct: Math.round((monetary.facturacion.value / INDIVIDUAL_TARGETS.facturacion) * 100) },
        beneficio: { ...monetary.beneficio, target: INDIVIDUAL_TARGETS.beneficio, pct: Math.round((monetary.beneficio.value / INDIVIDUAL_TARGETS.beneficio) * 100) },
      }
    })

    const totalFact = patchedLaners.reduce((sum, l) => sum + (l.facturacion?.value || 0), 0)
    const totalBen = patchedLaners.reduce((sum, l) => sum + (l.beneficio?.value || 0), 0)

    result = {
      company: {
        ...result.company,
        facturacion: {
          value: totalFact,
          target: INDIVIDUAL_TARGETS.facturacion * patchedLaners.length,
          pct: patchedLaners.length ? Math.round(totalFact / (INDIVIDUAL_TARGETS.facturacion * patchedLaners.length) * 100) : 0,
        },
        beneficio: {
          value: totalBen,
          target: INDIVIDUAL_TARGETS.beneficio * patchedLaners.length,
          pct: patchedLaners.length ? Math.round(totalBen / (INDIVIDUAL_TARGETS.beneficio * patchedLaners.length) * 100) : 0,
        },
      },
      laners: patchedLaners,
    }
  }

  return result
}

function applyExclusions(result, excludedLaners, monetaryExcludedLaners = []) {
  if (!result) return result
  const activityExcluded = new Set((excludedLaners || []).filter(Boolean).map(n => n.toLowerCase()))
  const monetaryExcluded = new Set((monetaryExcludedLaners || []).filter(Boolean).map(n => n.toLowerCase()))

  // Laners shown in the table = only activity-included (3º active)
  const activeLaners = (result.laners || []).filter(l => !activityExcluded.has(l.name.toLowerCase()))

  // For company totals, sum each KPI from the right set
  const allLaners = result.laners || []
  function sumKpi(key, lanerSet) {
    const total = lanerSet.reduce((acc, l) => acc + (l[key]?.value || 0), 0)
    const target = INDIVIDUAL_TARGETS[key] ? INDIVIDUAL_TARGETS[key] * lanerSet.length : 0
    return { value: total, target, pct: target > 0 ? Math.round((total / target) * 100) : 0 }
  }

  // Activity KPIs (LPs/BPs/OBVs): only active 3º leiners
  // Monetary KPIs (Facturación/Beneficio): active 3º + those not in monetaryExcluded
  const monetaryLaners = allLaners.filter(l => !monetaryExcluded.has(l.name.toLowerCase()))

  const company = {
    facturacion: sumKpi('facturacion', monetaryLaners),
    beneficio:   sumKpi('beneficio',   monetaryLaners),
    lps:  sumKpi('lps',  activeLaners),
    bps:  sumKpi('bps',  activeLaners),
    obvs: sumKpi('obvs', activeLaners),
  }

  // Bajas with monetary counting: excluded from activity but included in monetary
  const activeSet = new Set(activeLaners.map(l => l.name.toLowerCase()))
  const bajaMonetaryLaners = monetaryLaners
    .filter(l => !activeSet.has(l.name.toLowerCase()))
    .map(l => ({
      name: l.name,
      facturacion: l.facturacion,
      beneficio: l.beneficio,
      isBaja: true,
    }))

  return { company, laners: activeLaners, bajaLaners: bajaMonetaryLaners, companyTotals: result.companyTotals || null }
}

function applyLanerNameMap(result, lanerNameMap) {
  if (!result?.laners?.length || !lanerNameMap) return result

  const sheetMaps = Object.values(lanerNameMap).filter(v => v && typeof v === 'object')
  const isLegacyFlatMap = !sheetMaps.length && Object.values(lanerNameMap).some(v => typeof v === 'string')
  const mapsToRead = isLegacyFlatMap ? [lanerNameMap] : sheetMaps

  const inverseMap = new Map()
  mapsToRead.forEach(map => {
    Object.entries(map).forEach(([airtableName, sheetName]) => {
      const normalizedSheetName = normName(sheetName)
      if (normalizedSheetName && !inverseMap.has(normalizedSheetName)) {
        inverseMap.set(normalizedSheetName, airtableName)
      }
    })
  })

  if (!inverseMap.size) return result

  const mergedLaners = new Map()
  let mappedCount = 0

  result.laners.forEach(laner => {
    const airtableName = inverseMap.get(normName(laner.name))
    if (!airtableName) return
    mappedCount += 1

    const existing = mergedLaners.get(airtableName) || {
      facturacion: { value: 0 },
      beneficio: { value: 0 },
      lps: { value: 0 },
      bps: { value: 0 },
      obvs: { value: 0 },
    }

    mergedLaners.set(airtableName, {
      facturacion: { value: existing.facturacion.value + (laner.facturacion?.value || 0) },
      beneficio: { value: existing.beneficio.value + (laner.beneficio?.value || 0) },
      lps: { value: existing.lps.value + (laner.lps?.value || 0) },
      bps: { value: existing.bps.value + (laner.bps?.value || 0) },
      obvs: { value: existing.obvs.value + (laner.obvs?.value || 0) },
    })
  })

  if (!mappedCount) return result

  let laners = Array.from(mergedLaners.entries()).map(([name, kpis]) => ({
    name,
    ...applyIndividualTargets(kpis),
  }))

  // Distribute company-level totals equally among all mapped leiners
  const ct = result.companyTotals
  if (ct && laners.length > 0) {
    const n = laners.length
    laners = laners.map(l => ({
      ...l,
      facturacion: applyIndividualTargets({ facturacion: { value: (l.facturacion?.value || 0) + ct.facturacion / n } }).facturacion,
      beneficio:   applyIndividualTargets({ beneficio:   { value: (l.beneficio?.value   || 0) + ct.beneficio   / n } }).beneficio,
      lps:  ct.lps  ? applyIndividualTargets({ lps:  { value: (l.lps?.value  || 0) + ct.lps  / n } }).lps  : l.lps,
      bps:  ct.bps  ? applyIndividualTargets({ bps:  { value: (l.bps?.value  || 0) + ct.bps  / n } }).bps  : l.bps,
      obvs: ct.obvs ? applyIndividualTargets({ obvs: { value: (l.obvs?.value || 0) + ct.obvs / n } }).obvs : l.obvs,
    }))
  }

  const company = {
    facturacion: withTarget({ value: laners.reduce((sum, l) => sum + (l.facturacion?.value || 0), 0) + (ct?.facturacion && laners.length === 0 ? ct.facturacion : 0) }, 'facturacion', laners.length),
    beneficio: withTarget({ value: laners.reduce((sum, l) => sum + (l.beneficio?.value || 0), 0) + (ct?.beneficio && laners.length === 0 ? ct.beneficio : 0) }, 'beneficio', laners.length),
    lps: withTarget({ value: laners.reduce((sum, l) => sum + (l.lps?.value || 0), 0) }, 'lps', laners.length),
    bps: withTarget({ value: laners.reduce((sum, l) => sum + (l.bps?.value || 0), 0) }, 'bps', laners.length),
    obvs: withTarget({ value: laners.reduce((sum, l) => sum + (l.obvs?.value || 0), 0) }, 'obvs', laners.length),
  }

  // Remap bajaLaners sheet names → Airtable names
  const bajaLaners = (result.bajaLaners || []).map(baja => {
    const airtableName = inverseMap.get(normName(baja.name))
    return { ...baja, name: airtableName || baja.name }
  })

  // Include baja monetary KPIs in company facturacion/beneficio totals
  const bajaFactTotal = bajaLaners.reduce((sum, l) => sum + (l.facturacion?.value || 0), 0)
  const bajaBenTotal  = bajaLaners.reduce((sum, l) => sum + (l.beneficio?.value || 0), 0)
  const companyWithBajas = {
    ...company,
    facturacion: withTarget({ value: (company.facturacion?.value || 0) + bajaFactTotal }, 'facturacion', laners.length),
    beneficio:   withTarget({ value: (company.beneficio?.value   || 0) + bajaBenTotal  }, 'beneficio',   laners.length),
  }

  return { company: companyWithBajas, laners, bajaLaners }
}

// Company facturación / beneficio come from the team's LEINN vs Holded sheet
// (row "FACT/Bº LEINN") when it is readable; otherwise from the tracker.
export async function fetchCompanyLiveData(company) {
  const result = await fetchTrackerData(company)
  if (!result?.company) return result
  const holded = await fetchHoldedTotals(company.name, API_KEY)
  if (!holded) return result
  const n = result.laners?.length || 0
  return {
    ...result,
    company: {
      ...result.company,
      facturacion: withTarget({ value: holded.facturacion }, 'facturacion', n),
      beneficio:   withTarget({ value: holded.beneficio },   'beneficio',   n),
    },
    financialSource: { type: 'holded', tab: holded.tab, tracker: { facturacion: result.company.facturacion?.value, beneficio: result.company.beneficio?.value } },
  }
}

async function fetchTrackerData(company) {
  const excluded = company.excluded_laners || []
  const monetaryExcluded = company.monetary_excluded_laners || []
  if (company.sheets_config?.length > 0) {
    return applyLanerNameMap(
      applyExclusions(await parseMappedSheets(company.sheets_config), excluded, monetaryExcluded),
      company.laner_name_map
    )
  } else if (company.data_mode === 'auto' && company.spreadsheet_id) {
    return applyLanerNameMap(
      applyExclusions(await parseGeneralSheet(company.spreadsheet_id), excluded, monetaryExcluded),
      company.laner_name_map
    )
  } else if (company.data_mode === 'mapping') {
    return applyLanerNameMap(
      applyExclusions(await parseMappedSheet(company.spreadsheet_id, company.sheet_config), excluded, monetaryExcluded),
      company.laner_name_map
    )
  } else {
    const entries = await getManualEntries(company.id)
    if (!entries || entries.length === 0) return null

    const companyEntry = entries.find(e => !e.laner_id)
    const lanerEntries = entries.filter(e => e.laner_id)

    function entryToKpis(e) {
      const kpi = (v, t) => ({ value: v || 0, target: t || 0, pct: t ? Math.round(((v || 0) / t) * 100) : 0 })
      return {
        facturacion: kpi(e.facturacion, e.facturacion_target),
        beneficio: kpi(e.beneficio, e.beneficio_target),
        lps: kpi(e.lps, e.lps_target),
        bps: kpi(e.bps, e.bps_target),
        obvs: kpi(e.obvs, e.obvs_target),
      }
    }

    return {
      company: companyEntry ? entryToKpis(companyEntry) : null,
      laners: lanerEntries.map(e => ({ name: e.laner_id, ...entryToKpis(e) })),
    }
  }
}
