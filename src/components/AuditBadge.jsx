const RESULT_STYLES = {
  apto: { background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' },
  no_apto: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' },
  pendiente: { background: 'var(--surface-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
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
