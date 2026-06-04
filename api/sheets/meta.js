import { google } from 'googleapis'

function getAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const key = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  return new google.auth.JWT(email, null, key, ['https://www.googleapis.com/auth/spreadsheets.readonly'])
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') return res.status(200).end()

  const { spreadsheetId } = req.query
  if (!spreadsheetId) return res.status(400).json({ error: 'Missing spreadsheetId' })

  try {
    const auth = getAuth()
    const sheets = google.sheets({ version: 'v4', auth })
    const { data } = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' })
    const sheetNames = (data.sheets || []).map(s => s.properties.title)
    res.json({ sheets: sheetNames })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
}
