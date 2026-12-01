import type { IDBPTransaction } from 'idb'
import { starterCups } from '../core/cups'
import { offsetMinutes, type CupTemplate, type EntryDetails, type LocalBackup } from '../core/drink-contract'
import type { Entity, Profile } from '../core/types'
import type { WaterDB, stores } from './database'

type Reading = IDBPTransaction<WaterDB, typeof stores, 'readonly' | 'readwrite'>
export const detailKey = (profile: Profile, id: string) => 'detail:' + JSON.stringify([profile, id])
export const receiptKey = (profile: Profile, id: string) => 'receipt:' + JSON.stringify([profile, id])
export const cupKey = (profile: Profile) => 'cups:' + profile
export async function readCups(tx: Reading, profile: Profile) {
  return ((await tx.objectStore('meta').get(cupKey(profile)))?.value as CupTemplate[]) ?? starterCups
}
export async function readDetails(tx: Reading, rows: Entity[]) {
  const details = await Promise.all(
    rows
      .filter((e) => e.kind === 'entry')
      .map(async (e) => {
        const saved = (await tx.objectStore('meta').get(detailKey(e.profile, e.id)))?.value as
          EntryDetails | undefined
        // An older UI may have corrected the occurrence; the dated entity is authoritative.
        return saved && { ...saved, utcOffsetMinutes: offsetMinutes(e.occurredAt, e.timeZone) }
      }),
  )
  return details.filter((d): d is EntryDetails => Boolean(d))
}
export async function checksum(backup: LocalBackup) {
  const bytes = new TextEncoder().encode(JSON.stringify(backup))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const recoveryKey = (profile: Profile, id: string) => 'recovery:' + profile + '|' + id
export async function readRecoveries(tx: Reading, profile: Profile) {
  const prefix = recoveryKey(profile, '')
  const records = await tx.objectStore('meta').getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))
  return records.map((row) => row.value as { entityId: string; originalId: string })
}
