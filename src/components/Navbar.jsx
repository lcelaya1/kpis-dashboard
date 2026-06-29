import { Link, useLocation } from 'react-router-dom'
import { Building2, ClipboardCheck, Settings, BarChart3 } from 'lucide-react'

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
        <Link to="/" className="flex items-center mr-8">
          <span className="font-bold text-xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>LEINN KPIs</span>
        </Link>
        <div className="inline-flex rounded-xl p-1">
          {NAV.map(({ to, icon: Icon, label }) => {
            const active = to === '/' ? pathname === '/' : pathname.startsWith(to)
            return (
              <Link
                key={to}
                to={to}
                className="flex items-center px-3 py-1.5 rounded-lg text-sm transition-all"
                style={{
                  color: active ? '#132741' : 'var(--text-secondary)',
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  fontWeight: active ? 700 : 500,
                }}
              >
                {label}
              </Link>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
