// Company-level facturación / beneficio from each team's "CUADRO DE INDICADORES
// LEINN VS HOLDED P&G" sheet (row "FACT/Bº LEINN"). Used instead of the tracker
// totals for the two financial KPIs. Self-contained (plain fetch, no
// import.meta) so both the app and the snapshot cron can use it.
// Sheets must be shared as "Anyone with the link can view".

// Source: "SEGUIMIENTO 4º CURSO 26/27" (tabs BCN, MLG, MAD), column "LEINN VS HOLDED P&G".
export const HOLDED_SHEETS = {
  INTRA:  '1UhjbUuJPzR3bkjnNM0M5L8PrAMw2dwVaaxDdtEW3HBA',
  GAMAN:  '1GfXIKI47P29r53CYeyoKX5-KJZJkVstDySL6Bh624uw',
  GINKKO: '1Nz4qgColIluI1yDXLDPi4wsz0yD3uFt8_LW6n98Veo4',
  SHAPE:  '1d7rFar5ergxOhsOx9VO_oDJ-yb0XnHTvm4bcu_EWRyc',
  KEIOS:  '1l5RSbPNgAhf8-wXWJ2kpfUdvVdylZOXHIfiObiatSpQ',
  NOVA:   '1oQarvr75jPCZRQbkEroYILiw9I6Xam5z5cCmBFJ1hAs',
  DANU:   '17v03bgrSCROUGn2rQVSlA-ZDVbhtIkNuAa6v20NZy0E',
  OWNIT:  '1JVoBZ_wbPOhrUym4TFma4sWXXvv4fyB9vOL6iMKDOiU',
  KAN:    '17OMS7ByHFGitIPn4S0Z542bAZuzZoITsbT-YhwMGaXE',
  VINTIA: '1OtOpSMI4cD53azthR86OqIGXsK8s38mEQjIIjdvVtck',
  ZIPSO:  '1vieW8Tvp3khIjdXhWlvXMhMlQ8Z47TXx8AYBR0FqPUg',
  PRODOX: '1dsgvo3l_o0uQX8X8RGjbRZuD3q170_uD3xmHPRMyEbE',
}

// Teams whose Holded sheet can't be shared by link: their audit tab is pulled with
// IMPORTRANGE into one tab per company of this link-shared "puente" sheet
// (B1 = audit tab to read, data from A4). Update B1 there each audit round.
export const HOLDED_BRIDGE_ID = '1CeHwL7K-6sIzw55eJvao0MNoTnVhasR0MlpJGkzW6V4'
const BRIDGE_TABS = ['INTRA', 'KAN', 'KEIOS', 'NOVA']

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets'

const MONTHS = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6,
  jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12,
}

function parseNumber(str) {
  const clean = String(str ?? '').replace(/[€\s ]/g, '')
  if (!clean || !/\d/.test(clean)) return null
  const lastDot = clean.lastIndexOf('.')
  const lastComma = clean.lastIndexOf(',')
  const n = lastDot > lastComma
    ? parseFloat(clean.replace(/,/g, ''))
    : parseFloat(clean.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// "AUDIT DIC 26", "AUDIT DICIEMBRE 2026", "Audit Mayo25", " AUDIT NOV 2025." → sortable number
function auditTabDate(name) {
  // "AUDIT 02/12/2026"
  const num = name.match(/audit\S*\s*\d{1,2}\/(\d{1,2})\/(\d{2,4})/i)
  if (num) {
    const year = num[2].length === 2 ? 2000 + Number(num[2]) : Number(num[2])
    return year * 100 + Number(num[1])
  }
  const m = name.toLowerCase().match(/audit\S*\s*([a-zñ]{3})[a-zñ]*\.?\s*(\d{2,4})/)
  if (!m || !MONTHS[m[1]]) return null
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2])
  return year * 100 + MONTHS[m[1]]
}

// Most recent "AUDIT <mes> <año>" tab. An undated "CUADRO DE INDICADORES" tab
// is the team's live sheet (e.g. Gaman) and wins over dated audit tabs.
export function pickHoldedTab(names) {
  const dated = names
    .map(n => ({ n, d: auditTabDate(n) ?? (/cuadro/i.test(n) ? Infinity : null) }))
    .filter(x => x.d)
    .sort((a, b) => b.d - a.d)
  return dated[0]?.n || null
}

// Row containing "FACT/Bº LEINN": the first two numbers after that cell.
export function extractHoldedTotals(rows) {
  for (const row of rows) {
    const idx = row.findIndex(v => /^\s*FACT\s*\/\s*B/i.test(v || ''))
    if (idx === -1) continue
    const nums = row.slice(idx + 1).map(parseNumber).filter(v => v !== null)
    if (nums.length >= 2) return { facturacion: nums[0], beneficio: nums[1] }
  }
  return null
}

const cache = new Map()

// → { facturacion, beneficio, tab } or null when the sheet is unreadable or has no total.
export async function fetchHoldedTotals(companyName, apiKey) {
  const id = HOLDED_SHEETS[(companyName || '').trim().toUpperCase()]
  if (!id || !apiKey) return null
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < 60_000) return hit.value
  let value = null
  try {
    if (BRIDGE_TABS.includes(companyName.trim().toUpperCase())) {
      const tab = companyName.trim().toUpperCase()
      const res = await fetch(`${BASE}/${HOLDED_BRIDGE_ID}/values/${encodeURIComponent(`${tab}!A1:Z70`)}?key=${apiKey}`)
      if (res.ok) {
        const rows = (await res.json()).values || []
        const totals = extractHoldedTotals(rows.slice(3))
        if (totals) value = { ...totals, tab: rows[0]?.[1] || tab }
      }
      cache.set(id, { at: Date.now(), value })
      return value
    }
    const meta = await fetch(`${BASE}/${id}?fields=sheets.properties.title&key=${apiKey}`)
    if (meta.ok) {
      const names = ((await meta.json()).sheets || []).map(s => s.properties.title)
      const tab = pickHoldedTab(names)
      if (tab) {
        const res = await fetch(`${BASE}/${id}/values/${encodeURIComponent(`${tab}!A1:Z60`)}?key=${apiKey}`)
        if (res.ok) {
          const totals = extractHoldedTotals((await res.json()).values || [])
          if (totals) value = { ...totals, tab }
        }
      }
    }
  } catch {
    value = null
  }
  cache.set(id, { at: Date.now(), value })
  return value
}
