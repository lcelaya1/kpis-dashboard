import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import Overview from './views/Overview'
import CompanyDetail from './views/CompanyDetail'
import Audits from './views/Audits'
import Compare from './views/Compare'
import Admin from './views/Admin'
import Individual from './views/Individual'

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
        <Navbar />
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/company/:id" element={<CompanyDetail />} />
          <Route path="/individual" element={<Individual />} />
          <Route path="/audits" element={<Audits />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/admin" element={<Admin />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}
