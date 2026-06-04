export const LAB_COLORS = {
  Barcelona: 'bg-blue-700',
  Madrid: 'bg-orange-700',
  Málaga: 'bg-emerald-700',
}

export const LAB_DOT_COLORS = {
  Barcelona: 'bg-blue-600',
  Madrid: 'bg-orange-600',
  Málaga: 'bg-emerald-700',
}

export const LAB_TEXT_COLORS = {
  Barcelona: 'text-blue-700',
  Madrid: 'text-orange-700',
  Málaga: 'text-emerald-700',
}

export const AUDIT_TYPES = ['financiera', 'legal', 'tecnologica']
export const AUDIT_LABELS = {
  financiera: 'Financiera',
  legal: 'Legal',
  tecnologica: 'Tecnológica',
}
export const AUDIT_LETTERS = {
  financiera: 'Fiscal',
  legal: 'Legal',
  tecnologica: 'Tech',
}
// Periods per cohort year: { cohort → [{ key, label }] }
export const AUDIT_PERIODS_BY_COHORT = {
  '3º': [
    { key: 'dic_2025', label: 'Dic 2025' },
    { key: 'may_2026', label: 'May 2026' },
  ],
  '4º': [
    { key: 'may_2025', label: 'May 2025' },
    { key: 'dic_2026', label: 'Dic 2026' },
  ],
}
export const DEFAULT_AUDIT_PERIODS = AUDIT_PERIODS_BY_COHORT['3º']

export const KPI_KEYS = ['facturacion', 'beneficio', 'lps', 'bps', 'obvs']
export const KPI_LABELS = {
  facturacion: 'Facturación',
  beneficio: 'Beneficio',
  lps: 'LPs',
  bps: 'BPs',
  obvs: 'OBVs',
}
export const KPI_FORMAT = {
  facturacion: 'currency',
  beneficio: 'currency',
  lps: 'integer',
  bps: 'integer',
  obvs: 'integer',
}

export const ACTIVE_COHORT_YEAR = '3º'

// Individual KPI targets (fixed per LEINNer)
// Company target = individual target × number of LEINNers
export const INDIVIDUAL_TARGETS = {
  facturacion: 15000,
  beneficio: 7500,
  bps: 66,
  lps: 18,
  obvs: 150,
}

export function computeCompanyTargets(lanerCount) {
  return Object.fromEntries(
    Object.entries(INDIVIDUAL_TARGETS).map(([k, v]) => [k, v * lanerCount])
  )
}

export const SNAPSHOT_LABELS = [
  { key: '31_mayo', label: '31 Mayo' },
  { key: '4_junio', label: '4 Junio' },
  { key: '1_septiembre', label: '1 Septiembre' },
]

export function pctPalette(pct) {
  if (pct >= 100) {
    return {
      text: 'text-emerald-700',
      bg: 'bg-emerald-600',
      bgLight: 'bg-emerald-100',
      hex: '#15803d',
    }
  }
  if (pct >= 90) {
    return {
      text: 'text-green-600',
      bg: 'bg-green-500',
      bgLight: 'bg-green-100',
      hex: '#16a34a',
    }
  }
  if (pct >= 75) {
    return {
      text: 'text-amber-600',
      bg: 'bg-amber-500',
      bgLight: 'bg-amber-100',
      hex: '#d97706',
    }
  }
  if (pct >= 60) {
    return {
      text: 'text-yellow-500',
      bg: 'bg-yellow-400',
      bgLight: 'bg-yellow-100',
      hex: '#eab308',
    }
  }
  if (pct >= 50) {
    return {
      text: 'text-orange-600',
      bg: 'bg-orange-500',
      bgLight: 'bg-orange-100',
      hex: '#ea580c',
    }
  }
  return {
    text: 'text-red-600',
    bg: 'bg-red-500',
    bgLight: 'bg-red-100',
    hex: '#dc2626',
  }
}

export function pctColor(pct) {
  return pctPalette(pct).text
}

export function pctBg(pct) {
  return pctPalette(pct).bg
}

export function pctBgLight(pct) {
  return pctPalette(pct).bgLight
}

export function formatValue(value, type) {
  if (value == null || value === undefined) return '—'
  if (type === 'currency') {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  }
  return value.toLocaleString('es-ES')
}

export const SEED_COMPANIES = [
  { name: 'BCN Company 1', lab: 'Barcelona', color: '#1d4ed8', data_mode: 'auto', spreadsheet_id: '1-QQYCYt0JWrzAEHPXCQGdSfB-Sixd9wD0kz3J7sOv4o', sheet_config: null },
  { name: 'BCN Company 2', lab: 'Barcelona', color: '#1d4ed8', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'BCN Company 3', lab: 'Barcelona', color: '#1d4ed8', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'BCN Company 4', lab: 'Barcelona', color: '#1d4ed8', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  {
    name: 'OWNIT', lab: 'Madrid', color: '#c2410c', data_mode: 'mapping',
    spreadsheet_id: '1zgTP_cjx6mDP7Ihwh3OibD3i2NcFCYvOIZXhf54D3rc',
    sheet_config: {
      mode: 'mapping', summary_sheet: 'Tracker Ownit', company_row: 'last',
      laner_name_col: 'B',
      kpi_columns: { obvs_value: 'C', lps_value: 'E', bps_value: 'G', cp_value: 'I', beneficio_value: 'K', facturacion_value: 'M' },
      targets: { obvs: 150, lps: 18, bps: 66, beneficio: 7000, facturacion: 15000 },
      monetary_sheet_config: {
        sheet_name: 'Tracker Ownit',
        range: 'J:K',
        laner_name_col: 'A',
        facturacion_col: 'J',
        beneficio_col: 'K',
        data_start_row: 2,
      },
    },
  },
  { name: 'MAD Company 2', lab: 'Madrid', color: '#c2410c', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MAD Company 3', lab: 'Madrid', color: '#c2410c', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MAD Company 4', lab: 'Madrid', color: '#c2410c', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MAD Company 5', lab: 'Madrid', color: '#c2410c', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MAD Company 6', lab: 'Madrid', color: '#c2410c', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MLG Company 1', lab: 'Málaga', color: '#065f46', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
  { name: 'MLG Company 2', lab: 'Málaga', color: '#065f46', data_mode: 'manual', spreadsheet_id: null, sheet_config: null },
]
