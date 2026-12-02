import { openDB, unwrap, type DBSchema, type IDBPDatabase } from 'idb'
import type { Conflict, DaySummary, Entity, SyncOperation } from '../core/types'
import { onboardingBirthKey } from '../core/onboarding'
export interface WaterDB extends DBSchema {
  entities: {
    key: [string, string]
    value: Entity
    indexes: {
      'profile-date': [string, string]
      'profile-kind': [string, string]
      'profile-kind-date': [string, string, string]
    }
  }
  days: { key: string; value: DaySummary; indexes: { 'profile-date': [string, string] } }
  meta: { key: string; value: { key: string; value: unknown } }
  backups: { key: string; value: { id: string; createdAt: number; payload: unknown } }
  outbox: {
    key: string
    value: SyncOperation
    indexes: { 'profile-order': [string, number]; 'profile-entity': [string, string] }
  }
  conflicts: { key: string; value: Conflict; indexes: { profile: string } }
}
export const stores = ['entities', 'days', 'meta', 'backups', 'outbox', 'conflicts'] as const
export function openWaterDB(
  name = 'health-water-v3',
  localEdition = false,
  boot?: import('../core/startup').BootAttempt,
  invalid?: () => void,
): Promise<IDBPDatabase<WaterDB>> {
  return openDB<WaterDB>(name, 1, {
    blocked() {
      if (!boot?.signal.aborted) boot?.phase('blocked')
    },
    blocking(_old, _next, event) {
      ;(event.target as IDBDatabase).close()
      invalid?.()
    },
    terminated() {
      invalid?.()
    },
    upgrade(db, _old, _next, tx) {
      if (boot?.signal.aborted) {
        tx.abort()
        return
      }
      boot?.protect(tx)
      boot?.phase('upgrade')
      const e = db.createObjectStore('entities', { keyPath: ['profile', 'id'] })
      e.createIndex('profile-date', ['profile', 'date'])
      e.createIndex('profile-kind', ['profile', 'kind'])
      e.createIndex('profile-kind-date', ['profile', 'kind', 'date'])
      db.createObjectStore('days', { keyPath: 'key' }).createIndex('profile-date', ['profile', 'date'])
      const meta = db.createObjectStore('meta', { keyPath: 'key' })
      if (localEdition) {
        // Losing optional provenance should leave a usable ledger with a voluntary-only guide.
        try {
          unwrap(meta).put({ key: onboardingBirthKey, value: true }).onerror = (event) =>
            event.preventDefault()
        } catch {
          /* No provenance will be claimed. */
        }
      }
      db.createObjectStore('backups', { keyPath: 'id' })
      const o = db.createObjectStore('outbox', { keyPath: 'id' })
      o.createIndex('profile-order', ['profile', 'order'])
      o.createIndex('profile-entity', ['profile', 'entityId'])
      db.createObjectStore('conflicts', { keyPath: 'id' }).createIndex('profile', 'profile')
    },
  })
}
export const profileRange = (profile: string) => IDBKeyRange.bound([profile, ''], [profile, '\uffff'])
