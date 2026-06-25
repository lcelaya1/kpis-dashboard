import { Link, useLocation } from 'react-router-dom'
import { BarChart3, Building2, ClipboardCheck, Settings } from 'lucide-react'

const NAV = [
  { to: '/', icon: Building2, label: 'Companies' },
  { to: '/individual', icon: BarChart3, label: 'Individual' },
  { to: '/audits', icon: ClipboardCheck, label: 'Auditorías' },
  { to: '/admin', icon: Settings, label: 'Admin' },
]

export default function Navbar() {
  const { pathname } = useLocation()
  return (
    <nav style={{ backgroundColor: 'var(--surface)', borderBottom: '1px solid var(--border)' }} className="sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-6 flex items-center gap-1 h-13">
        <Link to="/" className="flex items-center gap-2 mr-8">
          <BarChart3 size={17} style={{ color: 'var(--accent)' }} strokeWidth={2.5} />
          <span className="font-semibold text-sm" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>LEINN KPIs</span>
        </Link>
        {NAV.map(({ to, icon: Icon, label }) => {
          const active = to === '/' ? pathname === '/' : pathname.startsWith(to)
          return (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors"
              style={{
                color: active ? '#FFFFFF' : 'var(--text-secondary)',
                backgroundColor: active ? 'var(--accent)' : 'transparent',
                fontWeight: active ? 500 : 400,
              }}
            >
              <Icon size={14} />
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
