import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login } = useAuth()
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  async function handleLogin() {
    setError(null)
    setLoading(true)
    try {
      const result = await login()
      const email = result.user.email || ''
      if (!email.endsWith('@teamlabs.es')) {
        await result.user.delete()
        setError('Acceso restringido a cuentas @teamlabs.es')
      }
    } catch (e) {
      if (e.code !== 'auth/popup-closed-by-user') {
        setError('No se pudo iniciar sesión. Inténtalo de nuevo.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6"
      style={{ background: 'var(--bg)' }}>
      <div className="w-full max-w-sm rounded-2xl p-8 flex flex-col items-center gap-6"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>

        <div className="flex flex-col items-center gap-1 text-center">
          <span className="font-bold text-2xl" style={{ fontFamily: 'Rubik, sans-serif', color: 'var(--text)' }}>
            LEINN KPIs
          </span>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Inicia sesión con tu cuenta TeamLabs
          </p>
        </div>

        <button
          onClick={handleLogin}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
          style={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', color: 'var(--text)' }}>
          <GoogleIcon />
          {loading ? 'Iniciando sesión...' : 'Continuar con Google'}
        </button>

        {error && (
          <p className="text-xs text-center" style={{ color: '#DC2626' }}>{error}</p>
        )}

        <p className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
          Solo accesible para cuentas <strong>@teamlabs.es</strong>
        </p>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4"/>
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/>
      <path d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z" fill="#FBBC05"/>
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 6.293C4.672 4.165 6.656 3.58 9 3.58z" fill="#EA4335"/>
    </svg>
  )
}
