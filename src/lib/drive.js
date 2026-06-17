const CLIENT_ID = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID
const DRIVE_ROOT = '15-khhPrfKwFIr5heUT6GvFlLQ9dF34cM'
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly'

let _tokenClient = null
let _accessToken = null

function loadGIS() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve()
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.onload = resolve
    script.onerror = reject
    document.head.appendChild(script)
  })
}

export async function getDriveToken() {
  await loadGIS()
  return new Promise((resolve, reject) => {
    _tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error))
        _accessToken = resp.access_token
        resolve(resp.access_token)
      },
    })
    _tokenClient.requestAccessToken({ prompt: 'consent' })
  })
}

async function driveList(folderId, token, pageToken = null) {
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: 'nextPageToken,files(id,name,mimeType,webViewLink)',
    pageSize: '1000',
  })
  if (pageToken) params.set('pageToken', pageToken)
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Drive API error ${res.status}`)
  const data = await res.json()
  let files = data.files || []
  if (data.nextPageToken) {
    files = files.concat(await driveList(folderId, token, data.nextPageToken))
  }
  return files
}

// Folder structure varies by type:
//   FINANZAS: TYPE / TRIMESTER / LAB / MAYO|NOVIEMBRE / files
//   LEGAL:    TYPE / TRIMESTER / "MAYO 2026"|"NOVIEMBRE 2025" / files  (year in folder name, no lab)
//   TECH:     TYPE / TRIMESTER / LAB / MAYO|NOVIEMBRE / files  (assumed same as FINANZAS)
// TYPE folder sets audit type; month/year folder sets period.

const TYPE_MAP = { FINANZAS: 'finanzas', LEGAL: 'legal', TECH: 'tech' }

function parseMonthFolder(folderName) {
  const upper = folderName.toUpperCase().trim()
  // Strip numeric prefix: "01_NOVIEMBRE" → "NOVIEMBRE", "02_MAYO" → "MAYO"
  const clean = upper.replace(/^\d+_/, '')
  // Match "MAYO", "NOVIEMBRE", "MAYO 2026", "NOVIEMBRE 2025"
  const m = clean.match(/^(MAYO|NOVIEMBRE)(?:\s+(20\d{2}))?$/)
  if (!m) return null
  return { month: m[1] === 'MAYO' ? 'may' : 'nov', year: m[2] || null }
}

async function collectFilesWithContext(folderId, token, ctx = {}) {
  const items = await driveList(folderId, token)
  const result = []
  for (const item of items) {
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      const upper = item.name.toUpperCase().trim()
      const newCtx = { ...ctx }
      if (TYPE_MAP[upper]) {
        newCtx.type = TYPE_MAP[upper]
      } else {
        const mp = parseMonthFolder(item.name)
        if (mp) {
          newCtx.month = mp.month
          if (mp.year) newCtx.year = mp.year  // year from folder (e.g. LEGAL "MAYO 2026")
        }
        // else: trimester (1º,2º…) or lab (BARCELONA,MADRID,MÁLAGA) — pass through
      }
      result.push(...await collectFilesWithContext(item.id, token, newCtx))
    } else {
      result.push({ file: item, ctx })
    }
  }
  return result
}

// Extract year and company from a filename
function extractFromFilename(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '').trim()

  // TECH pattern: "Checklist Auditoría TECH 25-26 3º - Auditors - COMPANY"
  // Company is the last segment after " - "
  const techMatch = base.match(/- Auditors\s*-\s*(.+)$/i)
  if (techMatch) {
    const company = techMatch[1].trim().toLowerCase()
    // Derive year from academic year pattern "25-26": may→2026, nov→2025 (resolved in syncDriveLinks)
    return { year: null, company }
  }

  // General pattern: look for 4-digit year, then fall back to 2-digit (e.g. "Mayo 26" → 2026)
  const yearMatch = base.match(/\b(20\d{2})\b/)
  let year = yearMatch?.[1] || null
  if (!year) {
    const shortYearMatch = base.match(/\b(?:mayo|noviembre|may|nov(?:iembre)?)\s+(\d{2})\b/i)
    if (shortYearMatch) year = `20${shortYearMatch[1]}`
  }

  // Strip boilerplate to isolate company name
  let cleaned = base
    .replace(/informe\s+(de\s+)?auditor[ií]a\s+(financiera?|legal|tech|tecnol[oó]gic[ao]?)/gi, '')
    .replace(/auditor[ií]a\s+(legal|tech|financiera?|tecnol[oó]gic[ao]?)/gi, '')
    .replace(/informe\s+auditor[ií]a/gi, '')
    .replace(/\b(mayo|noviembre|may|november|nov)\b/gi, '')
    .replace(/\b20\d{2}\b/g, '')
    .replace(/\b(fdo|aje|ok|firmado|revisada|definitiva|tras|revision|plan|cierre|12|y)\b/gi, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

  return { year, company: cleaned || null }
}

export async function syncDriveLinks(token) {
  const allFiles = await collectFilesWithContext(DRIVE_ROOT, token)
  const links = {}

  for (const { file, ctx } of allFiles) {
    const { type, month } = ctx
    if (!type || !month) continue

    const parsed = extractFromFilename(file.name)

    // Year resolution order:
    // 1. Folder context (LEGAL "MAYO 2026" folder)
    // 2. Filename 4-digit year (FINANZAS)
    // 3. Academic year derivation from "25-26" pattern (TECH)
    let year = ctx.year || parsed?.year
    if (!year) {
      const acadMatch = file.name.match(/\b(\d{2})-(\d{2})\b/)
      if (acadMatch) {
        const y1 = 2000 + parseInt(acadMatch[1])
        const y2 = 2000 + parseInt(acadMatch[2])
        year = (month === 'may' ? y2 : y1).toString()
      }
    }
    if (!year) continue

    const period = `${month}_${year}`
    const company = parsed?.company || file.id
    const key = `${company}__${type}__${period}`

    // Prefer PDF over Google Doc when there's a duplicate
    if (!links[key] || file.name.toLowerCase().endsWith('.pdf')) {
      links[key] = { url: file.webViewLink, fileName: file.name, company }
    }
  }

  return links
}

// Match a company name from Firestore to the parsed Drive company key
export function findDriveLink(links, companyName, auditType, period) {
  const name = companyName.toLowerCase().trim()
  const key = `${name}__${auditType}__${period}`
  if (links[key]) return links[key].url

  // Fuzzy: company names partially match
  for (const [k, v] of Object.entries(links)) {
    const [kCompany, kType, kPeriod] = k.split('__')
    if (kType !== auditType || kPeriod !== period) continue
    if (name.includes(kCompany) || kCompany.includes(name)) return v.url
  }

  return null
}
