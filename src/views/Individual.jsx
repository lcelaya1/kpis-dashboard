import { useState, useEffect } from 'react'
import { ChevronDown, ChevronUp, LayoutList, Table2 } from 'lucide-react'
import CustomSelect from '../components/CustomSelect'
import { getSnapshot, upsertSnapshot } from '../lib/db'
import { useCompanies } from '../hooks/useCompanies'
import { fetchCompanyLiveData } from '../lib/sheets'
import { KPI_KEYS, KPI_LABELS, KPI_FORMAT, formatValue, pctColor, ACTIVE_COHORT_YEAR } from '../lib/constants'

const LABS = ['Todos los labs', 'Barcelona', 'Madrid', 'Málaga']
const LAB_SHORT = { Barcelona: 'BCN', Madrid: 'MAD', Málaga: 'MLG' }

const GENERATION_TABS = [
  { key: 'Todos', label: 'Todos' },
  { key: '1º', label: '1º' },
  { key: '2º', label: '2º' },
  { key: '3º', label: '3º' },
  { key: '4º', label: '4º' },
  { key: 'Graduados', label: 'Graduados' },
]

async function loadAllData(companies) {
  const results = {}
  await Promise.allSettled(
    companies.map(async (c) => {
      try {
        const cached = await getSnapshot(c.id, 'live_cache')
        if (cached) {
          const cachedAt = cached.created_at?.toDate?.() ?? new Date(cached.created_at)
          if (Date.now() - cachedAt.getTime() < 30 * 60 * 1000) {
            results[c.id] = { company: cached.company_kpis, laners: cached.laners_kpis }
            return
          }
        }
        const live = await fetchCompanyLiveData(c)
        if (live) {
          results[c.id] = { company: live.company, laners: live.laners }
          await upsertSnapshot(c.id, 'live_cache', live.company, live.laners, c.data_mode)
        }
      } catch { }
    })
  )
  return results
}

function LabAccordion({ labName, labCompanies, getLaners, status }) {
  const [open, setOpen] = useState(true)
  const shortName = LAB_SHORT[labName] || labName
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
      <button
        className="w-full flex items-center justify-between px-5 py-3 text-left transition-opacity hover:opacity-70"
        style={{ background: 'var(--surface-raised)' }}
        onClick={() => setOpen(o => !o)}
      >
        <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)', letterSpacing: '0.1em' }}>
          {shortName}
        </span>
        {open ? <ChevronUp size={14} style={{ color: 'var(--text-muted)' }} /> : <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />}
      </button>
      {open && (
        <div className="p-3 space-y-3" style={{ background: 'var(--surface)' }}>
          {labCompanies.map(c => (
            <CompanyAccordion key={c.id} company={c} laners={getLaners(c)} status={status} />
          ))}
        </div>
      )}
    </div>
  )
}

function LanerSubGroup({ label, laners, total }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        className="w-full flex items-center justify-between px-5 py-2.5 text-left hover:opacity-70 transition-opacity"
        style={{ background: 'var(--surface)' }}
        onClick={() => setOpen(o => !o)}
      >
        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)', letterSpacing: '0.06em' }}>{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{laners.length}/{total}</span>
          {open ? <ChevronUp size={13} style={{ color: 'var(--text-muted)' }} /> : <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />}
        </div>
      </button>
      {open && (
        <div className="overflow-x-auto" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <table className="w-full text-sm" style={{ tableLayout: 'auto' }}>
            <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
              <tr>
                <th className="text-left px-5 py-2 font-medium text-xs" style={{ color: 'var(--text-muted)', width: '20%' }}>LEINNer</th>
                {KPI_KEYS.map(k => (
                  <th key={k} colSpan={2} className="text-left px-4 py-2 font-medium text-xs whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{KPI_LABELS[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody style={{ background: 'var(--surface)' }}>
              {laners.map((laner, i) => (
                <tr key={i} style={{ borderBottom: i < laners.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                  <td className="px-5 py-2.5 font-medium whitespace-nowrap" style={{ color: 'var(--text)' }}>{laner.name}</td>
                  {KPI_KEYS.map(k => {
                    const kpi = laner[k]
                    if (!kpi) return (
                      <>
                        <td key={k+'v'} className="px-4 py-2.5 whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>—</td>
                        <td key={k+'p'} className="pr-4 py-2.5" />
                      </>
                    )
                    return (
                      <>
                        <td key={k+'v'} className="pl-4 py-2.5 whitespace-nowrap" style={{ color: 'var(--text)' }}>{formatValue(kpi.value, KPI_FORMAT[k])}</td>
                        <td key={k+'p'} className="pl-1 pr-6 py-2.5 whitespace-nowrap">
                          <span className={`text-xs font-semibold tabular-nums ${pctColor(kpi.pct)}`}>{kpi.pct}%</span>
                        </td>
                      </>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function CompanyAccordion({ company, laners, status }) {
  const [open, setOpen] = useState(false)

  const statusFiltered = laners.filter(l => {
    if (status === 'Todos los KPIs') return true
    const allDone = KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)
    return status === 'KPIs Completados' ? allDone : !allDone
  })

  const completedCount = laners.filter(l => KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)).length

  return (
    <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
      {/* Company header */}
      <button
        className="w-full flex items-center justify-between px-4 py-2.5 text-left transition-colors hover:opacity-80"
        style={{ background: 'var(--surface)' }}
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2.5">
          <span className="font-semibold text-sm" style={{ color: 'var(--text)' }}>{company.name}</span>
          {completedCount === laners.length && laners.length > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: '#ECFDF5', color: '#059669' }}>
              Completado
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {completedCount}/{laners.length} completados
          </span>
          {open ? <ChevronUp size={14} style={{ color: 'var(--text-muted)' }} /> : <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />}
        </div>
      </button>

      {/* LEINNer rows */}
      {open && (
        <div className="px-4 pt-1.5 pb-3 space-y-2" style={{ background: 'var(--surface)' }}>
          {statusFiltered.length === 0 ? (
            <p className="px-2 py-2 text-sm" style={{ color: 'var(--text-muted)' }}>No hay LEINNers</p>
          ) : (
            <>
              {[
                { label: 'KPIs pendientes', group: statusFiltered.filter(l => !KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)), defaultOpen: true },
                { label: 'KPIs completados', group: statusFiltered.filter(l => KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)), defaultOpen: false },
              ].filter(s => s.group.length > 0).map(({ label, group, defaultOpen }) => (
                <div key={label} className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                  <LanerSubGroup label={label} laners={group} defaultOpen={defaultOpen} total={statusFiltered.length} />
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function Individual() {
  const { companies, loading: companiesLoading } = useCompanies()
  const [lab, setLab] = useState('Todos los labs')
  const [status, setStatus] = useState('Todos los KPIs')
  const [generation, setGeneration] = useState('Todos')
  const [kpiMap, setKpiMap] = useState({})
  const [dataLoading, setDataLoading] = useState(false)
  const [viewMode, setViewMode] = useState('group')

  const filtered = companies.filter((c) => {
    const matchesLab = lab === 'Todos los labs' || c.lab === lab
    const cohortYear = c.cohort_year || ACTIVE_COHORT_YEAR
    const matchesGen = generation === 'Todos' || cohortYear === generation || (generation === 'Graduados' && c.graduado)
    return matchesLab && matchesGen
  })

  useEffect(() => {
    if (!companies.length) return
    setDataLoading(true)
    loadAllData(companies).then(setKpiMap).finally(() => setDataLoading(false))
  }, [companies])

  // Group companies by lab
  const labGroups = []
  const labSeen = {}
  for (const c of filtered) {
    const labKey = c.lab || 'Sin lab'
    if (!labSeen[labKey]) { labSeen[labKey] = []; labGroups.push({ lab: labKey, companies: labSeen[labKey] }) }
    labSeen[labKey].push(c)
  }

  function getLaners(company) {
    const data = kpiMap[company.id]
    if (!data?.laners) return []
    const excluded = new Set((company.excluded_laners || []).map(n => n.toLowerCase()))
    return data.laners
      .filter(l => !excluded.has(l.name?.toLowerCase()) && !l.isBaja)
      .map(l => ({ ...l, companyName: company.name, lab: company.lab }))
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      {/* Generation tabs + filters + view toggle */}
      <div className="flex items-center justify-between gap-3 mb-8">
        <div className="inline-flex rounded-xl p-1 items-center" style={{ background: 'var(--surface-raised)', height: '44px' }}>
          {GENERATION_TABS.map(({ key, label }) => {
            const active = generation === key
            return (
              <button key={key} onClick={() => { setGeneration(key); setLab('Todos los labs'); setStatus('Todos los KPIs') }}
                className="px-5 py-2 rounded-lg text-sm transition-all"
                style={{
                  background: active ? 'var(--accent)' : 'transparent',
                  color: active ? '#132741' : 'var(--text-secondary)',
                  fontWeight: active ? 700 : 500,
                }}>
                {label}
              </button>
            )
          })}
        </div>
        <div className="flex items-stretch gap-2">
          {viewMode === 'table' && (
            <>
              <CustomSelect value={status} onChange={setStatus} options={['Todos los KPIs', 'KPIs Completados', 'KPIs Pendientes']} width="170px" height="44px" />
              <CustomSelect value={lab} onChange={setLab} options={LABS} width="150px" height="44px" />
            </>
          )}
          <div className="flex rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)', height: '44px' }}>
            {[{ mode: 'group', Icon: LayoutList, title: 'Grupos' }, { mode: 'table', Icon: Table2, title: 'Tabla' }].map(({ mode, Icon, title }) => (
              <button key={mode} title={title} onClick={() => { setViewMode(mode); setLab('Todos los labs'); setStatus('Todos los KPIs') }}
                className="px-3 flex items-center transition-colors"
                style={{
                  background: viewMode === mode ? 'var(--surface-raised)' : 'var(--surface)',
                  color: viewMode === mode ? 'var(--text)' : 'var(--text-muted)',
                  borderRight: mode === 'group' ? '1px solid var(--border)' : 'none',
                }}>
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {companiesLoading || dataLoading ? (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Cargando...</p>
      ) : viewMode === 'group' ? (
        <div className="space-y-4">
          {labGroups.map(({ lab: labName, companies: labCompanies }) => (
            <LabAccordion key={labName} labName={labName} labCompanies={labCompanies} getLaners={getLaners} status={status} />
          ))}
          {labGroups.length === 0 && (
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No hay empresas para este filtro.</p>
          )}
        </div>
      ) : (() => {
        const allLaners = filtered.flatMap(c => getLaners(c)).filter(l => {
          if (status === 'Todos los KPIs') return true
          const allDone = KPI_KEYS.every(k => (l[k]?.pct ?? 0) >= 100)
          return status === 'KPIs Completados' ? allDone : !allDone
        }).sort((a, b) => a.name.localeCompare(b.name, 'es'))
        return (
          <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)' }}>
            <table className="w-full text-sm table-auto">
              <thead style={{ background: 'var(--surface-raised)', borderBottom: '1px solid var(--border)' }}>
                <tr>
                  <th className="text-left px-5 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>LEINNer</th>
                  <th className="text-left px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>Empresa</th>
                  {KPI_KEYS.map(k => (
                    <th key={k} colSpan={2} className="text-left px-4 py-3 font-medium" style={{ color: 'var(--text-secondary)' }}>{KPI_LABELS[k]}</th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ background: 'var(--surface)' }}>
                {allLaners.length === 0 ? (
                  <tr><td colSpan={2 + KPI_KEYS.length * 2} className="px-5 py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                    {filtered.length === 0
                      ? 'No hay empresas que correspondan a estos filtros.'
                      : 'No hay LEINNers con datos para los filtros seleccionados.'}
                  </td></tr>
                ) : allLaners.map((laner, i) => {
                  const allDone = KPI_KEYS.every(k => (laner[k]?.pct ?? 0) >= 100)
                  return (
                    <tr key={i} style={{ borderBottom: i < allLaners.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                      <td className="px-5 py-2.5 font-medium" style={{ color: 'var(--text)', minWidth: 200 }}>
                        <div className="flex items-center gap-2 truncate" title={laner.name}>
                          {allDone && <span style={{ color: '#059669' }}>✓</span>}
                          {laner.name}
                        </div>
                      </td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary)' }}>{laner.companyName}</td>
                      {KPI_KEYS.map(k => {
                        const kpi = laner[k]
                        if (!kpi) return (
                          <>
                            <td key={k+'v'} className="px-4 py-2.5 w-px" style={{ color: 'var(--text-muted)' }}>—</td>
                            <td key={k+'p'} className="pl-1 pr-5 py-2.5" style={{ color: 'var(--text-muted)' }}>—</td>
                          </>
                        )
                        return (
                          <>
                            <td key={k+'v'} className="px-4 py-2.5 w-px whitespace-nowrap" style={{ color: 'var(--text)' }}>{formatValue(kpi.value, KPI_FORMAT[k])}</td>
                            <td key={k+'p'} className="pl-1 pr-5 py-2.5 whitespace-nowrap">
                              <span className={`text-xs font-medium tabular-nums ${pctColor(kpi.pct)}`}>{kpi.pct}%</span>
                            </td>
                          </>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      })()}
    </div>
  )
}
