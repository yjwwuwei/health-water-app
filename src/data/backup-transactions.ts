import type { IDBPTransaction } from 'idb'
import type { CheckedImport, ImportPoint, RestoreImpact } from '../core/backup'
import type { LocalBackup, ProfileBinding } from '../core/drink-contract'
import type { Backup, Entity } from '../core/types'
import type { PlanBackup } from '../core/plan-backup'
import { appendImportPlans, restorePlans } from './plan-import'
import { readJournal, writeJournal } from './goal-plans'
import type { WaterDB, stores } from './database'
import {
  canonical,
  equal,
  importReceipt,
  observe,
  planImport,
  pointKey,
  pointPrefix,
  type Delta,
  type Fact,
  type ImportSnapshot,
  type Reading,
  type Watch,
} from './backup-plan'
import { cupKey, detailKey, readCups, receiptKey, recoveryKey } from './local-details'

type Writing = IDBPTransaction<WaterDB, typeof stores, 'readwrite'>
export interface BackupWrites {
  putEntity(entity: Entity): Promise<void>
  changedDates: Set<string>
}
const owner = 'guest'
export function checkId(id: string) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)) throw new Error('操作标识无效')
}
export async function checkBackupOwner(tx: Reading, binding: ProfileBinding) {
  const current = (await tx.objectStore('meta').get('binding:vnext-local'))?.value
  // An unreadable identity can leave a ledger without its binding. The explicit recovery panel
  // previews that empty binding at generation zero; any new binding invalidates its confirmation.
  if (
    binding.ownerProfileId !== owner ||
    !equal(current ?? { ownerProfileId: owner, profileGeneration: 0 }, binding)
  )
    throw new Error('资料已切换，请重新预览')
}
function affected(delta: Delta): Watch {
  return {
    ids: [
      ...delta.rows.map((r) => r.after.entity.id),
      ...delta.links.flatMap((l) => [l.originalId, l.entityId]),
    ],
    days: [],
    cups: delta.cups.map((c) => c.after.id),
    commands: delta.rows.flatMap((r) =>
      [r.before?.detail, r.after.detail].flatMap((d) => (d ? [d.commandId] : [])),
    ),
  }
}
async function writeFact(tx: Writing, writes: BackupWrites, previous: Fact | null, next: Fact) {
  if (!equal(previous?.entity, next.entity)) await writes.putEntity(next.entity)
  if (next.entity.kind === 'entry' && previous?.detail?.beverage !== next.detail?.beverage)
    writes.changedDates.add(next.entity.date)
  const meta = tx.objectStore('meta'),
    detail = next.detail,
    key = detailKey(owner, next.entity.id)
  if (!detail) {
    if (previous?.detail) await meta.delete(key)
    return
  }
  const receipt = receiptKey(owner, detail.commandId)
  const prior = (await meta.get(receipt))?.value as { entityId: string } | undefined
  if (prior && prior.entityId !== next.entity.id) throw new Error('此命令已绑定其他记录')
  if (!equal(previous?.detail, detail)) await meta.put({ key, value: detail })
  if (!prior)
    await meta.put({ key: receipt, value: { entityId: next.entity.id, createdAt: detail.recordedAt } })
}
async function writeCups(tx: Writing, delta: Delta, undo = false) {
  if (!delta.cups.length) return
  const cups = new Map((await readCups(tx, owner)).map((c) => [c.id, c]))
  for (const change of delta.cups) {
    const cup = undo ? change.before : change.after
    if (cup) cups.set(cup.id, cup)
    else cups.delete(change.after.id)
  }
  await tx.objectStore('meta').put({
    key: cupKey(owner),
    value: [...cups.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
  })
}
export async function applyImport(
  tx: Writing,
  backup: Backup | LocalBackup | PlanBackup,
  checked: CheckedImport,
  writes: BackupWrites,
) {
  const { command } = checked
  checkId(command.id)
  await checkBackupOwner(tx, command.binding)
  if (((await tx.objectStore('meta').get('vnext:identity'))?.value ?? null) !== command.ledgerId)
    throw new Error('账本标识已变化，请重新预览')
  const meta = tx.objectStore('meta'),
    key = importReceipt(command.id),
    signature = canonical(command)
  const prior = (await meta.get(key))?.value as { signature: string; pointId: string | null } | undefined
  if (prior) {
    if (prior.signature !== signature) throw new Error('同一操作不能更换文件、策略或资料')
    return { value: prior.pointId }
  }
  const { preview, delta } = await planImport(tx, backup, command)
  if (!equal(preview, checked)) throw new Error('文件、策略或账本已变化，请重新预览')
  let pointId: string | null = null
  if (preview.changed) {
    pointId = command.id
    const point: ImportPoint = {
      id: pointId,
      createdAt: Date.now(),
      rows: delta.rows.length,
      cups: delta.cups.length,
      links: delta.links.length,
      restored: false,
      ...(delta.plans?.length ? { plans: delta.plans.length } : {}),
    }
    const watch = affected(delta)
    const copies = delta.rows
      .filter((r) => r.before && !r.before.entity.deleted && r.after.entity.deleted)
      .map((r) => ({
        originalId: r.after.entity.id,
        entityId: crypto.randomUUID(),
        commandId: crypto.randomUUID(),
      }))
    const snapshot: ImportSnapshot = { point, delta, watch, copies }
    await tx
      .objectStore('backups')
      .add({ id: pointKey(pointId), createdAt: point.createdAt, payload: snapshot })
    await appendImportPlans(tx, delta.plans ?? [], backup.version === 5 ? backup.planRevisions : [])
    for (const row of delta.rows) await writeFact(tx, writes, row.before, row.after)
    await writeCups(tx, delta)
    for (const link of delta.links) await meta.put({ key: recoveryKey(owner, link.originalId), value: link })
    await meta.put({ key: pointKey(pointId) + ':post', value: (await observe(tx, watch)).guard })
    await meta.add({ key: pointPrefix + pointId, value: point })
  }
  return { value: pointId, finish: () => meta.add({ key, value: { signature, pointId } }) }
}

async function readPoint(tx: Reading, binding: ProfileBinding, id: string) {
  checkId(id)
  await checkBackupOwner(tx, binding)
  const key = pointKey(id),
    meta = tx.objectStore('meta')
  const snapshot = (await tx.objectStore('backups').get(key))?.payload as ImportSnapshot | undefined
  const point = (await meta.get(pointPrefix + id))?.value as ImportPoint | undefined
  if (!snapshot || !point) throw new Error('找不到本资料的导入恢复点')
  const { delta, watch, copies } = snapshot
  if (!point.restored) {
    const state = await observe(tx, watch)
    if (state.guard !== (await meta.get(key + ':post'))?.value)
      throw new Error('导入后记录、杯型、回执或恢复关联已变化，无法撤回整批')
    const removingLinks = new Set(delta.links.map((l) => l.originalId))
    const touched = new Set(delta.rows.map((row) => row.after.entity.id))
    const legacyDates = new Set<string>()
    for (const { before } of delta.rows) {
      if (before?.entity.kind !== 'legacy' || before.entity.deleted) continue
      const date = before.entity.date
      if (legacyDates.has(date)) throw new Error('恢复将生成重复的旧汇总，无法撤回整批')
      legacyDates.add(date)
      const day = await tx.objectStore('entities').index('profile-kind-date').getAll([owner, 'legacy', date])
      if (day.some((e) => !e.deleted && !touched.has(e.id)))
        throw new Error('当日已有有效旧汇总，无法撤回整批')
    }
    const occupied = new Set(state.links.flatMap((l) => [l.originalId, l.entityId]))
    const existingOriginals = new Set(state.links.map((l) => l.originalId))
    for (const copy of copies) {
      if (existingOriginals.has(copy.originalId) && !removingLinks.has(copy.originalId))
        throw new Error('原记录已有恢复关联，无法撤回整批')
      if (
        occupied.has(copy.entityId) ||
        (await tx.objectStore('entities').getKey([owner, copy.entityId])) ||
        (await meta.getKey(receiptKey(owner, copy.commandId)))
      )
        throw new Error('新 ID 或恢复命令已被占用')
    }
  }
  const impact: RestoreImpact = {
    point,
    binding,
    copies: copies.map(({ originalId, entityId }) => ({ originalId, entityId })),
    tombstone: delta.rows.filter((r) => !r.before && !r.after.entity.deleted).length,
    previous: delta.rows.filter((r) => r.before && !(r.after.entity.deleted && !r.before.entity.deleted))
      .length,
  }
  const policies = point.restored ? undefined : await restorePlans(tx, delta.plans ?? [], delta.rows)
  if (policies?.hold) impact.hold = true
  return { snapshot, impact, revisions: policies?.revisions ?? [] }
}
export async function previewRestore(tx: Reading, binding: ProfileBinding, id: string) {
  return (await readPoint(tx, binding, id)).impact
}
export async function restorePoint(tx: Writing, preview: RestoreImpact, writes: BackupWrites) {
  const { snapshot, impact, revisions } = await readPoint(tx, preview.binding, preview.point.id)
  if (impact.point.restored) return { value: undefined }
  if (!equal(impact, preview)) throw new Error('恢复影响已变化，请重新预览')
  const { delta, copies } = snapshot,
    meta = tx.objectStore('meta'),
    now = Date.now()
  const newIds = new Map(copies.map((c) => [c.originalId, c]))
  for (const link of delta.links) await meta.delete(recoveryKey(owner, link.originalId))
  for (const { before, after } of delta.rows) {
    const e = after.entity,
      copy = newIds.get(e.id)
    if (copy && before) {
      const entity = { ...before.entity, id: copy.entityId, version: 1, updatedAt: now }
      const detail = before.detail && { ...before.detail, entityId: copy.entityId, commandId: copy.commandId }
      await writeFact(tx, writes, null, { entity, detail })
      await meta.add({ key: recoveryKey(owner, e.id), value: { originalId: e.id, entityId: copy.entityId } })
    } else if (before) {
      const entity = equal(before.entity, e)
        ? e
        : { ...before.entity, version: e.version + 1, updatedAt: now }
      await writeFact(tx, writes, after, { entity, detail: before.detail })
    } else if (!e.deleted)
      await writes.putEntity({ ...e, deleted: true, version: e.version + 1, updatedAt: now })
  }
  await writeCups(tx, delta, true)
  if (revisions.length) await writeJournal(tx, [...(await readJournal(tx)), ...revisions])
  return {
    value: undefined,
    finish: () =>
      meta.put({ key: pointPrefix + impact.point.id, value: { ...impact.point, restored: true } }),
  }
}
