// Firestore data access helpers — thin wrappers so views/hooks stay readable.
import {
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
  query, where, orderBy, limit, serverTimestamp, deleteDoc,
} from 'firebase/firestore'
import { db } from './firebase'

// ─── Companies ───────────────────────────────────────────────────────────────

export async function getCompanies() {
  // No where() — filter client-side to avoid composite index requirement
  const snap = await Promise.race([
    getDocs(collection(db, 'companies')),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Firestore timeout — ¿está la BD creada en Firebase Console?')), 10000)
    ),
  ])
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(d => d.active !== false)
    .sort((a, b) => a.lab.localeCompare(b.lab))
}

export async function getCompany(id) {
  const snap = await getDoc(doc(db, 'companies', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function saveCompany(id, data) {
  if (id) {
    await updateDoc(doc(db, 'companies', id), { ...data, updated_at: serverTimestamp() })
    return id
  } else {
    const ref = await addDoc(collection(db, 'companies'), {
      ...data,
      createdAt: serverTimestamp(),
      updated_at: serverTimestamp(),
    })
    return ref.id
  }
}

export async function updateExcludedLaners(companyId, excludedNames) {
  await updateDoc(doc(db, 'companies', companyId), {
    excluded_laners: excludedNames,
    updated_at: serverTimestamp(),
  })
}

export async function updateLanerConfig(companyId, { excludedLaners, monetaryExcludedLaners, nameMap, autoVinculado, bajaMonetaryOn }) {
  const patch = {
    excluded_laners: excludedLaners,
    monetary_excluded_laners: monetaryExcludedLaners,
    laner_name_map: nameMap,
    updated_at: serverTimestamp(),
  }
  if (autoVinculado !== undefined) patch.auto_vinculado = autoVinculado
  if (bajaMonetaryOn !== undefined) patch.baja_monetary_on = bajaMonetaryOn
  await updateDoc(doc(db, 'companies', companyId), patch)
}

// ─── Laners ──────────────────────────────────────────────────────────────────

export async function getLaners(companyId) {
  const q = query(collection(db, 'laners'), where('company_id', '==', companyId), where('active', '==', true))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function addLaner(data) {
  const ref = await addDoc(collection(db, 'laners'), data)
  return ref.id
}

export async function deactivateLaner(id) {
  await updateDoc(doc(db, 'laners', id), { active: false })
}

// ─── Audits ───────────────────────────────────────────────────────────────────
// Doc ID = `${companyId}_${auditType}` for easy upsert

export async function getAudits(companyId) {
  const q = companyId
    ? query(collection(db, 'audits'), where('company_id', '==', companyId))
    : query(collection(db, 'audits'))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function getAllAudits() {
  const snap = await getDocs(collection(db, 'audits'))
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function upsertAudit(companyId, auditType, result, notes = '', period = '') {
  const docId = period ? `${companyId}_${auditType}_${period}` : `${companyId}_${auditType}`
  await setDoc(doc(db, 'audits', docId), {
    company_id: companyId,
    audit_type: auditType,
    period,
    result,
    notes,
    updated_at: serverTimestamp(),
  }, { merge: true })
}

// ─── KPI Snapshots ────────────────────────────────────────────────────────────
// Doc ID = `${companyId}_${snapshotLabel}` for easy upsert

export async function getSnapshot(companyId, snapshotLabel) {
  const snap = await getDoc(doc(db, 'kpi_snapshots', `${companyId}_${snapshotLabel}`))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function getAllSnapshots(companyId) {
  const q = query(collection(db, 'kpi_snapshots'), where('company_id', '==', companyId))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function upsertSnapshot(companyId, snapshotLabel, companyKpis, lanersKpis, sourceMode, bajaLanersKpis = []) {
  const docId = `${companyId}_${snapshotLabel}`
  await setDoc(doc(db, 'kpi_snapshots', docId), {
    company_id: companyId,
    snapshot_label: snapshotLabel,
    snapshot_date: new Date().toISOString().split('T')[0],
    company_kpis: companyKpis,
    laners_kpis: lanersKpis,
    baja_laners_kpis: bajaLanersKpis,
    source_mode: sourceMode,
    created_at: serverTimestamp(),
    locked: true,
  }, { merge: false })
}

export async function setSnapshotLocked(companyId, snapshotLabel, locked) {
  const docId = `${companyId}_${snapshotLabel}`
  await updateDoc(doc(db, 'kpi_snapshots', docId), { locked })
}

// ─── Snapshot Schedules ──────────────────────────────────────────────────────

export async function getSnapshotSchedules() {
  const snap = await getDocs(collection(db, 'snapshot_schedules'))
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const ad = a.scheduled_for?.toDate?.() ?? new Date(a.scheduled_for)
      const bd = b.scheduled_for?.toDate?.() ?? new Date(b.scheduled_for)
      return ad - bd
    })
}

export async function saveSnapshotSchedule(id, data) {
  const ref = doc(db, 'snapshot_schedules', id)
  await setDoc(ref, {
    ...data,
    updated_at: serverTimestamp(),
  }, { merge: true })
}

export async function deleteSnapshotSchedule(id, snapshotKey) {
  await deleteDoc(doc(db, 'snapshot_schedules', id))
  if (snapshotKey) {
    const q = query(collection(db, 'kpi_snapshots'), where('snapshot_label', '==', snapshotKey))
    const snap = await getDocs(q)
    await Promise.all(snap.docs.map(d => deleteDoc(d.ref)))
  }
}

// ─── Manual KPI Entries ───────────────────────────────────────────────────────

export async function getManualEntries(companyId) {
  const q = query(
    collection(db, 'manual_kpi_entries'),
    where('company_id', '==', companyId),
    orderBy('entry_date', 'desc'),
    limit(50)
  )
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function addManualEntries(rows) {
  await Promise.all(rows.map(row => addDoc(collection(db, 'manual_kpi_entries'), row)))
}

// ─── Audit Drive Links ────────────────────────────────────────────────────────

export async function getDriveLinks() {
  const snap = await getDoc(doc(db, 'settings', 'drive_links'))
  return snap.exists() ? (snap.data().links || {}) : {}
}

export async function saveDriveLinks(links) {
  await setDoc(doc(db, 'settings', 'drive_links'), {
    links,
    synced_at: serverTimestamp(),
  })
}

export async function getDriveLinksManual() {
  const snap = await getDoc(doc(db, 'settings', 'drive_links_manual'))
  return snap.exists() ? (snap.data().links || {}) : {}
}

export async function saveDriveLinksManual(links) {
  await setDoc(doc(db, 'settings', 'drive_links_manual'), { links })
}

// ─── Audit Sheet Config ───────────────────────────────────────────────────────

export async function getAuditSheetConfig() {
  const snap = await getDoc(doc(db, 'settings', 'audit_sheet'))
  return snap.exists() ? snap.data() : null
}

export async function saveAuditSheetConfig(config) {
  await setDoc(doc(db, 'settings', 'audit_sheet'), {
    ...config,
    updated_at: serverTimestamp(),
  })
}
