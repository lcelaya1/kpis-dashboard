import { collection, getDocs, addDoc, setDoc, doc, deleteDoc } from 'firebase/firestore'
import { db } from './firebase'
import { SEED_COMPANIES, AUDIT_TYPES } from './constants'

export async function seedDatabase() {
  // Wipe existing companies + audits first (idempotent)
  const existingCompanies = await getDocs(collection(db, 'companies'))
  await Promise.all(existingCompanies.docs.map(d => deleteDoc(d.ref)))

  const existingAudits = await getDocs(collection(db, 'audits'))
  await Promise.all(existingAudits.docs.map(d => deleteDoc(d.ref)))

  // Seed fresh
  for (const company of SEED_COMPANIES) {
    const ref = await addDoc(collection(db, 'companies'), { ...company, active: true })
    for (const type of AUDIT_TYPES) {
      await setDoc(doc(db, 'audits', `${ref.id}_${type}`), {
        company_id: ref.id,
        audit_type: type,
        result: 'pendiente',
        notes: '',
      })
    }
  }
  console.log('Database seeded: 12 companies + 36 audits')
}
