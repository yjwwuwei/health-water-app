import { planLabel } from '../core/plans'
import type { IDBPTransaction } from 'idb'
import {
  canonical,
  equal,
  dateSpan,
  type CheckedImport,
  type ImportCommand,
  type ImportPoint,
} from '../core/backup'
export { canonical, equal } from '../core/backup'
import {
  beverageNames,
  offsetMinutes,
  type CupTemplate,
  type EntryDetails,
  type LocalBackup,
} from '../core/drink-contract'
import type { Backup, Entity } from '../core/types'
import type { PlanBackup } from '../core/plan-backup'
import { importPlans, type PlanChange } from './plan-import'
import type { stores, WaterDB } from './database'
import { cupKey, readCups, readDetails, readRecoveries, receiptKey } from './local-details'

export type Reading = IDBPTransaction<WaterDB, typeof stores, 'readonly' | 'readwrite'>
export type Link = { originalId: string; entityId: string }
export type Fact = { entity: Entity; detail: EntryDetails | null }
export type Pair<T> = { before: T | null; after: T }
export type Delta = { rows: Pair<Fact>[]; cups: Pair<CupTemplate>[]; links: Link[]; plans?: PlanChange[] }
export type Watch = { ids: string[]; days: string[]; cups: string[]; commands: string[] }
export interface ImportSnapshot {
  point: ImportPoint
  delta: Delta
  watch: Watch
  copies: (Link & { commandId: string })[]
}
export const pointKey = (id: string) => 'backup-import:guest:' + id
export const pointPrefix = 'backup-index:guest:'
export const importReceipt = (id: string) => 'backup-command:guest:' + id
const unique = (values: string[]) => [...new Set(values)].sort()

export async function observe(tx: Reading, watch: Watch) {
  const rows = tx.objectStore('entities'),
    meta = tx.objectStore('meta')
  const [byId, byDay, templates, links] = await Promise.all([
    Promise.all(unique(watch.ids).map((id) => rows.get(['guest', id]))),
    Promise.all(
      unique(watch.days).map((date) => rows.index('profile-kind-date').getAll(['guest', 'legacy', date])),
    ),
    readCups(tx, 'guest'),
    readRecoveries(tx, 'guest'),
  ])
  const entities = new Map<string, Entity>()
  for (const e of [...byId, ...byDay.flat().filter((e) => !e.deleted)]) if (e) entities.set(e.id, e)
  const details = new Map((await readDetails(tx, [...entities.values()])).map((d) => [d.entityId, d]))
  const facts = new Map(
    [...entities].map(([id, entity]) => [id, { entity, detail: details.get(id) ?? null }]),
  )
  const cups = new Map(templates.map((c) => [c.id, c]))
  const commands = unique([...watch.commands, ...[...details.values()].map((d) => d.commandId)])
  const receipts = new Map(
    await Promise.all(
      commands.map(
        async (id) =>
          [
            id,
            (await meta.get(receiptKey('guest', id)))?.value as
              { entityId: string; createdAt: number } | undefined,
          ] as const,
      ),
    ),
  )
  const ids = new Set([...watch.ids, ...entities.keys()])
  const guard = canonical([
    [...entities.keys()].sort().map((id) => facts.get(id)),
    unique(watch.cups).map((id) => [id, cups.get(id) ?? null]),
    links.filter((l) => ids.has(l.originalId) || ids.has(l.entityId)),
    [...receipts],
  ])
  return { facts, cups, links, receipts, guard }
}
const business = (e: Entity) => ({ ...e, updatedAt: 0, version: 0 })
function describeFact(entity: Entity, detail?: EntryDetails | null) {
  const drink = detail?.beverageSnapshot?.label ?? (detail ? beverageNames[detail.beverage] : '')
  return [
    entity.date,
    entity.amountMl + ' mL',
    drink,
    detail?.cup?.label,
    entity.deleted ? '删除标记' : '有效',
  ]
    .filter(Boolean)
    .join(' · ')
}
function describeCup(c: CupTemplate) {
  return [
    c.label,
    c.capacityMl + ' mL',
    c.beverageLabel ?? beverageNames[c.beverage],
    c.archivedAt !== null ? '已归档' : c.favorite ? '常用' : '在用',
    '排序 ' + c.sortOrder,
  ].join(' · ')
}

export async function planImport(
  tx: Reading,
  backup: Backup | LocalBackup | PlanBackup,
  command: ImportCommand,
) {
  const full = backup.version !== 3 ? backup : undefined
  const detailById = new Map(full?.details.map((d) => [d.entityId, d]))
  const watch: Watch = {
    ids: backup.entities.map((e) => e.id),
    cups: full?.cups.map((c) => c.id) ?? [],
    days: backup.entities.filter((e) => e.kind === 'legacy' && !e.deleted).map((e) => e.date),
    commands: full?.details.map((d) => d.commandId) ?? [],
  }
  const state = await observe(tx, watch)
  const savedCupLibrary = full?.cups.length ? await tx.objectStore('meta').getKey(cupKey('guest')) : undefined
  const delta: Delta = { rows: [], cups: [], links: [] }
  const range = dateSpan(backup.entities)
  const preview: CheckedImport = {
    command,
    guard: canonical(command) + state.guard,
    version: backup.version,
    range: range.first ? range.first + ' 至 ' + range.last : '无实体',
    added: 0,
    identical: 0,
    enriched: 0,
    conflicts: 0,
    total: backup.entities.length,
    blocked: 0,
    deleted: 0,
    cupCount: full?.cups.length ?? 0,
    cupAdded: 0,
    cupDefaults: 0,
    cupConflicts: 0,
    links: 0,
    changed: 0,
    differenceCount: 0,
    differences: [],
  }
  function difference(text: string) {
    preview.differenceCount++
    if (preview.differences.length < 20) preview.differences.push(text)
  }
  const facts = new Map(state.facts)
  const legacy = new Map(
    [...facts.values()]
      .filter((f) => f.entity.kind === 'legacy' && !f.entity.deleted)
      .map((f) => [f.entity.date, f.entity.id]),
  )
  function change(before: Fact | null, entity: Entity, detail: EntryDetails | null) {
    if (entity.kind === 'entry' && detail)
      detail = { ...detail, utcOffsetMinutes: offsetMinutes(entity.occurredAt, entity.timeZone) }
    const after = { entity, detail }
    delta.rows.push({ before, after })
    facts.set(entity.id, after)
    if (before?.entity.kind === 'legacy' && legacy.get(before.entity.date) === entity.id)
      legacy.delete(before.entity.date)
    if (entity.kind === 'legacy' && !entity.deleted) legacy.set(entity.date, entity.id)
    if (before && !before.entity.deleted && entity.deleted) preview.deleted++
  }
  // Stage incoming tombstones first so a recovered daily aggregate cannot shadow its original.
  const liveDays = new Set<string>()
  for (const e of [
    ...backup.entities.filter((e) => e.deleted),
    ...backup.entities.filter((e) => !e.deleted),
  ]) {
    const current = facts.get(e.id) ?? null
    if (current && current.entity.kind !== e.kind) throw new Error('同一 ID 的记录类型冲突')
    if (current?.entity.deleted && !e.deleted) {
      preview.blocked++
      difference(e.id + ' · 本机已有删除标记，拦截备份中的有效记录')
      continue
    }
    const incoming = detailById.get(e.id)
    if (e.kind === 'legacy' && !e.deleted) {
      if (liveDays.has(e.date)) throw new Error('备份同日存在多个有效旧汇总')
      liveDays.add(e.date)
      const other = legacy.get(e.date)
      if (other && other !== e.id) {
        preview.conflicts++
        difference(e.date + ' · 同日旧汇总，本机 ' + other + '，备份 ' + e.id)
        if (command.policy === 'keep') continue
        const prior = facts.get(other)!
        change(prior, { ...prior.entity, deleted: true, version: prior.entity.version + 1 }, prior.detail)
      }
    }
    const sameEntity = current && equal(business(current.entity), business(e))
    const changedDetail = incoming && !equal(current?.detail, incoming)
    const receipt = incoming && state.receipts.get(incoming.commandId)
    if (sameEntity && !changedDetail && receipt && receipt.entityId !== e.id)
      throw new Error('此命令已绑定其他记录')
    const needsReceipt = incoming && !receipt
    if (!current) preview.added++
    else if (sameEntity && !changedDetail && !needsReceipt) {
      preview.identical++
      continue
    } else if (sameEntity && incoming && (!current.detail || (!changedDetail && needsReceipt)))
      preview.enriched++
    else {
      preview.conflicts++
      difference(
        e.id +
          ' · 本机 ' +
          describeFact(current.entity, current.detail) +
          '；备份 ' +
          describeFact(e, incoming),
      )
      if (command.policy === 'keep' && !(e.deleted && !current.entity.deleted)) continue
    }
    if (e.kind === 'goal' && current && !current.entity.deleted && e.deleted)
      throw new Error('同日目标策略使用固定 ID，无法为这次删除建立可恢复的新 ID。请保留原文件，整批未导入。')
    if (receipt && receipt.entityId !== e.id) throw new Error('此命令已绑定其他记录')
    const saved = sameEntity
      ? current!.entity
      : current
        ? {
            ...e,
            version: Math.max(current.entity.version + 1, e.version),
            updatedAt: Math.max(current.entity.updatedAt, e.updatedAt),
          }
        : e
    change(current, saved, incoming ?? current?.detail ?? null)
  }
  for (const cup of full?.cups ?? []) {
    const before = state.cups.get(cup.id) ?? null
    if (equal(before, cup)) continue
    difference(
      '杯型 ' + cup.id + ' · 本机 ' + (before ? describeCup(before) : '无') + '；备份 ' + describeCup(cup),
    )
    if (!before) preview.cupAdded++
    else if (!savedCupLibrary) preview.cupDefaults++
    else {
      preview.cupConflicts++
      if (command.policy === 'keep') continue
    }
    delta.cups.push({ before, after: cup })
  }
  const outgoing = new Map(state.links.map((l) => [l.originalId, l.entityId]))
  const incoming = new Map(state.links.map((l) => [l.entityId, l.originalId]))
  for (const link of full?.restorations ?? []) {
    const from = outgoing.get(link.originalId),
      to = incoming.get(link.entityId)
    if ((from && from !== link.entityId) || (to && to !== link.originalId))
      throw new Error('备份与本机的恢复关联冲突')
    if (!facts.get(link.originalId)?.entity.deleted || !facts.has(link.entityId))
      throw new Error('导入策略会造成悬空恢复关联')
    if (from) continue
    outgoing.set(link.originalId, link.entityId)
    incoming.set(link.entityId, link.originalId)
    delta.links.push(link)
  }
  const checked = new Set<string>()
  for (const link of delta.links) {
    const path = new Set<string>()
    let id: string | undefined = link.originalId
    while (id && !checked.has(id)) {
      if (path.has(id)) throw new Error('与本机合并后恢复关联会形成循环')
      path.add(id)
      id = outgoing.get(id)
    }
    for (const key of path) checked.add(key)
  }
  preview.links = delta.links.length
  preview.changed = delta.rows.length + delta.cups.length + delta.links.length
  const policies = await importPlans(tx, backup.version === 5 ? backup.planRevisions : [], delta.rows)
  preview.guard += canonical(policies.guard)
  if (policies.hold) preview.hold = true
  if (policies.changes.length) {
    delta.plans = policies.changes
    preview.planCount = policies.changes.length
    preview.changed += policies.changes.length
    for (const change of policies.changes) {
      const p = change.after.at(-1)!
      difference(
        p.date +
          ' · 计划 ' +
          p.id +
          ' · 修订 ' +
          p.revision +
          ' · ' +
          planLabel(p) +
          (p.mode === 'medical' ? (p.scope === 'water' ? ' · 仅白水' : ' · 全部已知非酒精饮品') : '') +
          (p.deleted ? ' · 已取消' : ''),
      )
    }
  }
  return { preview, delta }
}
