const RESULT_STYLES = {
  apto:      { background: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0', borderRadius: '8px' },
  apto_condicionado: { background: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A', borderRadius: '8px' },
  no_apto:   { background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA', borderRadius: '8px' },
  pendiente: { background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '8px' },
}

const SHORT_AUDIT_LABELS = {
  financiera: 'Fiscal',
  legal: 'Legal',
  tecnologica: 'Tech',
}

export default function AuditBadge({ type, result }) {
  const style = RESULT_STYLES[result] || RESULT_STYLES.pendiente
  return (
    <span className="text-xs px-2.5 py-1 rounded-full font-medium leading-none" style={style}>
      {SHORT_AUDIT_LABELS[type] || type}
    </span>
  )
}
