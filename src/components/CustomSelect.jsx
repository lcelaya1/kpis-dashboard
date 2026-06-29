import { useState, useRef, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'

export default function CustomSelect({ label, value, onChange, options, width, height }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const selected = options.find(o => (o.value ?? o) === value)
  const displayLabel = selected?.label ?? selected ?? value

  return (
    <div className="flex flex-col gap-1" ref={ref} style={{ position: 'relative' }}>
      {label && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{label}</span>}
      <button onClick={() => setOpen(o => !o)}
        className="flex items-center justify-between gap-2 text-sm px-3 py-2 rounded-lg min-w-36"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', ...(width ? { width } : {}), ...(height ? { height } : {}) }}>
        <span>{displayLabel}</span>
        <ChevronDown size={15} style={{ opacity: 0.5, flexShrink: 0 }} />
      </button>
      {open && (
        <div className="absolute top-full mt-1 z-50 rounded-lg py-1 min-w-36"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
          {options.map(o => {
            const val = o.value ?? o
            const lbl = o.label ?? o
            const active = val === value
            return (
              <button key={val} onClick={() => { onChange(val); setOpen(false) }}
                className="w-full text-left px-3 py-2 text-sm hover:opacity-70 transition-opacity"
                style={{ color: 'var(--text)', fontWeight: active ? 600 : 400, background: active ? 'var(--surface-raised)' : 'transparent' }}>
                {lbl}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
