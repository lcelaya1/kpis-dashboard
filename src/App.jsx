import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import Overview from './views/Overview'
import CompanyDetail from './views/CompanyDetail'
import Audits from './views/Audits'
import Compare from './views/Compare'
import Admin from './views/Admin'
import Individual from './views/Individual'
import Login from './views/Login'
import { AuthProvider, useAuth } from './context/AuthContext'

const ADMIN_EMAILS = ['operaciones@teamlabs.es', 'laura.celaya@teamlabs.es']

function DesktopOnly({ children }) {
  return (
    <>
      <div className="hidden md:block">{children}</div>
      <div className="flex md:hidden min-h-screen flex-col items-center justify-center px-8 text-center gap-4"
        style={{ background: 'var(--bg)', color: 'var(--text)' }}>
        <span style={{ fontSize: '2.5rem' }}>🖥️</span>
        <p className="text-lg font-semibold" style={{ fontFamily: 'Rubik, sans-serif', color: 'var(--text)' }}>
          Solo disponible en escritorio
        </p>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Este panel está diseñado para pantallas grandes. Ábrelo desde un ordenador.
        </p>
      </div>
    </>
  )
}

function AppContent() {
  const { user } = useAuth()

  if (user === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Cargando...</p>
      </div>
    )
  }

  if (!user || !user.email?.endsWith('@teamlabs.es')) {
    return <Login />
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <Navbar />
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/company/:id" element={<CompanyDetail />} />
        <Route path="/individual" element={ADMIN_EMAILS.includes(user.email) ? <Individual /> : <Navigate to="/" replace />} />
        <Route path="/audits" element={<Audits />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/admin" element={ADMIN_EMAILS.includes(user.email) ? <Admin /> : <Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DesktopOnly>
          <AppContent />
        </DesktopOnly>
      </AuthProvider>
    </BrowserRouter>
  )
}
