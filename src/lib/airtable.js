const TOKEN = import.meta.env.VITE_AIRTABLE_TOKEN
const BASE  = import.meta.env.VITE_AIRTABLE_BASE_ID
const TABLE = import.meta.env.VITE_AIRTABLE_TABLE_ID

const STATUS_FIELD       = '👁️‍🗨️ IN 26/27...'
const COMPANY_FIELD      = 'NOMBRE TC'
const COMPANY_ORIG_FIELD = 'TC EVAL COMP. (from NOMBRE TC ORIGEN)'
const ACTIVE_YEAR        = '4º'

async function fetchPage(offset) {
  const params = 'pageSize=100' + (offset ? `&offset=${encodeURIComponent(offset)}` : '')
  const res = await fetch(`https://api.airtable.com/v0/${BASE}/${TABLE}?${params}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(`Airtable error ${res.status}: ${body?.error?.message || ''}`)
  }
  return res.json()
}

async function fetchAllPages() {
  const records = []
  let offset
  do {
    const page = await fetchPage(offset)
    records.push(...page.records)
    offset = page.offset
  } while (offset)
  if (records[0]) {
    const tcFields = Object.keys(records[0].fields).filter(k => k.toLowerCase().includes('tc') || k.toLowerCase().includes('comp') || k.toLowerCase().includes('eval'))
    console.log('[Airtable] TC/COMP/EVAL fields found:', tcFields)
  }
  return records
}

// Strip leading emoji/symbols from company name, e.g. "🟥 GINKKO" → "GINKKO"
export function cleanCompanyName(raw) {
  return raw.replace(/^[\p{Emoji}\s]+/u, '').trim()
}

export async function fetchAllLeiners() {
  const records = await fetchAllPages()

  return records
    .filter(r => {
      const status = r.fields[STATUS_FIELD]
      return Array.isArray(status) ? status[0] === ACTIVE_YEAR : status === ACTIVE_YEAR
    })
    .map(r => {
      const f = r.fields
      const tcRaw = Array.isArray(f[COMPANY_FIELD]) ? f[COMPANY_FIELD][0] : (f[COMPANY_FIELD] || '')
      const tcOrigenRaw = Array.isArray(f[COMPANY_ORIG_FIELD]) ? f[COMPANY_ORIG_FIELD][0] : (f[COMPANY_ORIG_FIELD] || '')
      return {
        id: r.id,
        fullName: f['FULL NAME LEINNER'] || '',
        firstName: f['Nombre LEINNER'] || '',
        company: cleanCompanyName(tcRaw),
        companyRaw: tcRaw,
        companyOrigen: cleanCompanyName(tcOrigenRaw),
        companyOrigenRaw: tcOrigenRaw,
        email: f['Email TL/'] || '',
        isBaja: false,
      }
    })
    .filter(l => l.fullName)
}

// Fetches all leiners for a company including bajas (any non-active status that still has a company assigned)
export async function fetchAllLeinersWithBajas() {
  const records = await fetchAllPages()

  return records
    .map(r => {
      const f = r.fields
      const tcRaw = Array.isArray(f[COMPANY_FIELD]) ? f[COMPANY_FIELD][0] : (f[COMPANY_FIELD] || '')
      const tcOrigenRaw = Array.isArray(f[COMPANY_ORIG_FIELD]) ? f[COMPANY_ORIG_FIELD][0] : (f[COMPANY_ORIG_FIELD] || '')
      const status = Array.isArray(f[STATUS_FIELD]) ? f[STATUS_FIELD][0] : (f[STATUS_FIELD] || '')
      const isActive = status === ACTIVE_YEAR
      return {
        id: r.id,
        fullName: f['FULL NAME LEINNER'] || '',
        firstName: f['Nombre LEINNER'] || '',
        company: cleanCompanyName(tcRaw),
        companyRaw: tcRaw,
        companyOrigen: cleanCompanyName(tcOrigenRaw),
        companyOrigenRaw: tcOrigenRaw,
        email: f['Email TL/'] || '',
        status,
        isBaja: !isActive,
      }
    })
    .filter(l => l.fullName)
}

// Returns unique company names (clean) from the 3º LEINNers
export async function fetchAirtableCompanies() {
  const leiners = await fetchAllLeiners()
  const seen = new Set()
  return leiners
    .filter(l => { if (seen.has(l.company)) return false; seen.add(l.company); return true })
    .map(l => ({ name: l.company, raw: l.companyRaw }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
