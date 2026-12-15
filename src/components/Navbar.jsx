import { Link, useLocation } from 'react-router-dom'
import { Building2, ClipboardCheck, Settings, BarChart3, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const NAV = [
  { to: '/', icon: Building2, label: 'Companies' },
  { to: '/individual', icon: BarChart3, label: 'Individual', adminOnly: true },
  { to: '/audits', icon: ClipboardCheck, label: 'Auditorías' },
  { to: '/admin', icon: Settings, label: 'Admin', adminOnly: true },
]

const ADMIN_EMAILS = ['operaciones@teamlabs.es', 'laura.celaya@teamlabs.es']

export default function Navbar() {
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  return (
    <nav style={{ backgroundColor: 'var(--surface)', borderBottom: '1px solid var(--border)' }} className="sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-6 flex items-center gap-1 h-13">
        <Link to="/" className="flex items-center mr-8">
          <span className="font-bold text-xl" style={{ color: 'var(--text)', fontFamily: 'Rubik, sans-serif' }}>LEINN KPIs</span>
        </Link>
        <div className="inline-flex rounded-xl p-1">
          {NAV.filter(({ adminOnly }) => !adminOnly || ADMIN_EMAILS.includes(user?.email)).map(({ to, icon: Icon, label }) => {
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
        <div className="ml-auto relative group">
          {user?.photoURL && (
            <img src={user.photoURL} alt="" className="w-8 h-8 rounded-full cursor-pointer" />
          )}
          <div className="absolute right-0 top-full pt-2 hidden group-hover:block z-50">
            <div className="rounded-xl pt-1 min-w-36 overflow-hidden"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
              <div className="px-3 py-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <p className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>{user?.displayName}</p>
                <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{user?.email}</p>
              </div>
              <button onClick={logout}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors rounded-b-xl hover:bg-[var(--surface-raised)]"
                style={{ color: 'var(--text)' }}>
                <LogOut size={14} />
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      </div>
    </nav>
  )
}
