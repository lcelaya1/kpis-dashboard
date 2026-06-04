import { useState } from 'react'
import { Download, CheckCircle, XCircle, Clock } from 'lucide-react'
import { useCompanies } from '../hooks/useCompanies'
import { useAudits, updateAudit } from '../hooks/useAudits'
import { AUDIT_TYPES, AUDIT_LABELS } from '../lib/constants'

const RESULT_STYLES = {
  apto: { background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' },
  no_apto: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' },
  pendiente: { background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
}
const RESULT_LABELS = { apto: 'Apto', no_apto: 'No apto', pendiente: 'Pendiente' }
const RESULT_ICONS = {
  apto: <CheckCircle size={11} />,
  no_apto: <XCircle size={11} />,
  pendiente: <Clock size={11} />,
}

const LAB_DOT = { Barcelona: '#2563eb', Madrid: '#ea580c', Málaga: '#059669' }

export default function Audits() {
  const { companies } = useCompanies()
  const { audits, reload } = useAudits()
  const [labFilter, setLabFilter] = useState('Todas')
  const [resultFilter, setResultFilter] = useState('Todas')

  const auditMap = {}
  for (const a of audits) {
    if (!auditMap[a.company_id]) auditMap[a.company_id] = {}
    auditMap[a.company_id][a.audit_type] = a
  }

  const LABS = ['Todas', 'Barcelona', 'Madrid', 'Málaga']
  const RESULTS = ['Todas', 'apto', 'no_apto', 'pendiente']

  let filtered = companies
  if (labFilter !== 'Todas') filtered = filtered.filter(c => c.lab === labFilter)
  if (resultFilter !== 'Todas') {
    filtered = filtered.filter(c =>
      AUDIT_TYPES.some(t => (auditMap[c.id]?.[t]?.result || 'pendiente') === resultFilter)
    )
  }

  const totalApto = companies.filter(c => AUDIT_TYPES.every(t => auditMap[c.id]?.[t]?.result === 'apto')).length
  const totalNoApto = companies.filter(c => AUDIT_TYPES.some(t => auditMap[c.id]?.[t]?.result === 'no_apto')).length

  async function cycle(company_id, audit_type) {
    const current = auditMap[company_id]?.[audit_type]?.result || 'pendiente'
    const next = current === 'pendiente' ? 'apto' : current === 'apto' ? 'no_apto' : 'pendiente'
    await updateAudit(company_id, audit_type, next)
    reload()
  }

  function exportCSV() {
    const rows = [['Empresa', 'Lab', 'Financiera', 'Legal', 'Tecnológica']]
    for (const c of companies) {
      rows.push([c.name, c.lab,
        auditMap[c.id]?.financiera?.result || 'pendiente',
        auditMap[c.id]?.legal?.result || 'pendiente',
        auditMap[c.id]?.tecnologica?.result || 'pendiente',
      ])
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' }))
    a.download = 'auditorias.csv'
    a.click()
  }

  const filterBtn = (active, label, onClick) => (
    <button onClick={onClick}
      className="px-3 py-1 rounded-full text-sm transition-colors"
      style={{
        background: active ? 'var(--text)' : 'var(--surface)',
        color: active ? '#fff' : 'var(--text-secondary)',
        border: '1px solid var(--border)',
      }}>
      {label}
    </button>
  )

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl" style={{ color: 'var(--text)', fontFamily: 'Lora, serif' }}>Auditorías</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            {totalApto}/{companies.length} empresas con todo apto · {totalNoApto} con al menos un no apto
          </p>
        </div>
        <button onClick={exportCSV}
          className="flex items-center gap-2 text-sm px-4 py-2 rounded-lg transition-opacity hover:opacity-70"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <Download size={13} />
          Exportar CSV
        </button>
      </div>

      <div className="flex gap-6 flex-wrap">
        <div className="flex gap-1.5 flex-wrap">
          {LABS.map(l => filterBtn(labFilter === l, l, () => setLabFilter(l)))}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {RESULTS.map(r => filterBtn(resultFilter === r, r === 'Todas' ? 'Todos' : RESULT_LABELS[r], () => setResultFilter(r)))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)', background: 'var(--surface)' }}>
        <table className="w-full text-sm">
          <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
            <tr>
              <th className="text-left px-5 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>Empresa</th>
              <th className="text-left px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>Lab</th>
              {AUDIT_TYPES.map(t => (
                <th key={t} className="text-center px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>{AUDIT_LABELS[t]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(c => (
              <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td className="px-5 py-3 font-medium" style={{ color: 'var(--text)' }}>
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: LAB_DOT[c.lab] || '#888' }} />
                    {c.name}
                  </div>
                </td>
                <td className="px-4 py-3" style={{ color: 'var(--text-muted)' }}>{c.lab}</td>
                {AUDIT_TYPES.map(t => {
                  const r = auditMap[c.id]?.[t]?.result || 'pendiente'
                  return (
                    <td key={t} className="px-4 py-3 text-center">
                      <button onClick={() => cycle(c.id, t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-opacity hover:opacity-70"
                        style={RESULT_STYLES[r]}>
                        {RESULT_ICONS[r]}
                        {RESULT_LABELS[r]}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="text-center py-12 text-sm" style={{ color: 'var(--text-muted)' }}>No hay empresas</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>Haz clic en el estado de una auditoría para cambiarlo</p>
    </div>
  )
}
