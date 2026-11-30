import { useState } from 'react'
import type { Profile } from '../../core/types'
import { ledger as repo } from '../../app/services'
export type ImportTarget = { profile: Profile; epoch: number }
export function useBackupImport(
  profile: Profile,
  scope: { current: number },
  current: (target: ImportTarget) => boolean,
  closeCloud: () => void,
) {
  const [importData, setImportData] = useState<{
    raw: string
    target: ImportTarget
    freezeLegacyUid?: string
    preview: { added: number; identical: number; conflicts: number; total: number }
  }>()
  async function preview(raw: string, target: ImportTarget, freezeLegacyUid?: string) {
    if (!current(target)) return
    const result = await repo.previewImport(target.profile, raw)
    if (current(target)) {
      setImportData({ raw, target, freezeLegacyUid, preview: result })
      closeCloud()
    }
  }
  async function applyImport(choice: 'keep' | 'replace') {
    if (!importData || !current(importData.target)) return
    const target = importData.target
    await repo.importBackup(target.profile, importData.raw, choice, importData.freezeLegacyUid)
    if (current(target)) setImportData(undefined)
  }
  async function importAccountLegacy() {
    const target = { profile, epoch: scope.current }
    const cloud = await import('../../cloud/firebase')
    if (!current(target)) return
    const uid = target.profile.slice(5)
    const backup = await cloud.readLegacyCloud(uid)
    await preview(JSON.stringify(backup), target, uid)
  }
  return { importData, setImportData, preview, applyImport, importAccountLegacy }
}
