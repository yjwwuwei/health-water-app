import { countAmount, emptyAmounts, evaluate, type Amounts } from '../core/plans'
import { dayAmounts, readPlans } from './goal-plans'
import type { IDBPTransaction } from 'idb'
import { offsetMinutes, type EntryDetails } from '../core/drink-contract'
import {
  moveOccurrence,
  occurrence,
  selectionLimit,
  type HistoryChange,
  type HistoryCommand,
  type HistoryPreview,
  type SnapshotInfo,
} from '../core/history'
import type { DrinkEntry, Profile } from '../core/types'
import { validateEntity } from '../core/validation'
import type { WaterDB, stores } from './database'
import { detailKey, readRecoveries } from './local-details'

type Reading = IDBPTransaction<WaterDB, typeof stores, 'readonly' | 'readwrite'>
type Writing = IDBPTransaction<WaterDB, typeof stores, 'readwrite'>
interface ShiftSnapshot {
  info: SnapshotInfo
  changes: HistoryChange[]
  restorations: { entityId: string; originalId: string }[]
}
const backupId = (profile: Profile, id: string) => 'history-shift:' + JSON.stringify([profile, id])
export const summaryPrefix = (profile: Profile) => 'history-summary:' + profile + '|'
export const historyReceiptKey = (profile: Profile, id: string) =>
  'history-command:' + JSON.stringify([profile, id])
export function commandSignature({ action }: HistoryCommand) {
  switch (action.kind) {
    case 'edit':
      return JSON.stringify([
        'edit',
        action.target.id,
        action.target.version,
        action.amountMl,
        action.occurredAt,
        action.timeZone,
      ])
    case 'shift':
      return JSON.stringify(['shift', action.days, action.targets.map((t) => [t.id, t.version])])
    case 'restore':
      return JSON.stringify(['restore', action.snapshotId])
  }
}
async function snapshot(tx: Reading, profile: Profile, id: string) {
  const row = await tx.objectStore('backups').get(backupId(profile, id))
  const value = row?.payload as ShiftSnapshot | undefined
  if (!value || value.info.id !== id) throw new Error('找不到这次纠错的本机快照')
  return value
}
async function linksFor(tx: Reading, profile: Profile, changes: HistoryChange[]) {
  const ids = new Set(changes.map((c) => c.before.id))
  return (await readRecoveries(tx, profile)).filter((r) => ids.has(r.entityId) || ids.has(r.originalId))
}
export async function writeHistorySnapshot(tx: Writing, plan: HistoryPreview, now: number) {
  const { id, binding, action } = plan.command
  const profile = binding.ownerProfileId
  let info: SnapshotInfo
  if (action.kind === 'shift') {
    info = { id, createdAt: now, count: plan.changes.length, shift: action.days, restored: false }
    const payload: ShiftSnapshot = {
      info,
      changes: plan.changes,
      restorations: await linksFor(tx, profile, plan.changes),
    }
    await tx.objectStore('backups').add({ id: backupId(profile, id), createdAt: now, payload })
  } else if (action.kind === 'restore') {
    const original = await snapshot(tx, profile, action.snapshotId)
    info = { ...original.info, restored: true }
    await tx
      .objectStore('backups')
      .put({ id: backupId(profile, info.id), createdAt: info.createdAt, payload: { ...original, info } })
  } else return
  await tx.objectStore('meta').put({ key: summaryPrefix(profile) + info.id, value: info })
}
export async function updateDetailOffset(tx: Writing, entry: DrinkEntry, details?: EntryDetails) {
  if (!details) return
  await tx.objectStore('meta').put({
    key: detailKey(entry.profile, entry.id),
    value: { ...details, utcOffsetMinutes: offsetMinutes(entry.occurredAt, entry.timeZone) },
  })
}
export async function prepareHistory(tx: Reading, command: HistoryCommand): Promise<HistoryPreview> {
  const { action, binding } = command,
    profile = binding.ownerProfileId
  const plan: HistoryPreview = { command, changes: [], days: [], problems: [] }
  const original = action.kind === 'restore' ? await snapshot(tx, profile, action.snapshotId) : undefined
  const saved = new Map(original?.changes.map((c) => [c.before.id, c]))
  const targets =
    action.kind === 'shift'
      ? action.targets
      : action.kind === 'edit'
        ? [action.target]
        : original!.changes.map((c) => ({ id: c.before.id, version: c.before.version + 1 }))
  if (
    !targets.length ||
    targets.length > selectionLimit ||
    new Set(targets.map((t) => t.id)).size !== targets.length
  )
    throw new Error('请选择 1–100 笔不重复的逐笔记录')
  if (action.kind === 'shift' && (!Number.isSafeInteger(action.days) || !action.days))
    throw new Error('请输入非零的整数天数')
  if (original?.info.restored) throw new Error('这次日期纠错已经恢复')
  if (
    original &&
    JSON.stringify(await linksFor(tx, profile, original.changes)) !== JSON.stringify(original.restorations)
  )
    plan.problems.push('恢复关联已变化，请核对当前记录')
  for (const target of targets) {
    const before = await tx.objectStore('entities').get([profile, target.id])
    const label = before ? before.date + ' · ' + before.amountMl + ' mL (' + target.id + ')' : target.id
    if (!before || before.deleted || before.kind !== 'entry' || before.version !== target.version) {
      const reason = !before
        ? '找不到原记录'
        : before.deleted
          ? '记录已删除'
          : before.kind !== 'entry'
            ? '不是逐笔记录'
            : '版本已变更'
      plan.problems.push(label + '：' + reason + '，请重新选择')
      continue
    }
    const details = (await tx.objectStore('meta').get(detailKey(profile, target.id)))?.value as
      EntryDetails | undefined
    try {
      const previous = saved.get(target.id)
      if (previous) {
        const expected = previous.details && {
          ...previous.details,
          utcOffsetMinutes: offsetMinutes(previous.after.occurredAt, previous.after.timeZone),
        }
        if (
          JSON.stringify(expected) !== JSON.stringify(details) ||
          before.source !== previous.before.source ||
          before.updatedAt !== original!.info.createdAt ||
          before.date !== previous.after.date ||
          before.timeZone !== previous.after.timeZone ||
          before.occurredAt !== previous.after.occurredAt ||
          before.amountMl !== previous.after.amountMl
        )
          throw new Error('当前内容与纠错后的版本不一致')
      }
      const after = action.kind === 'restore' ? occurrence(previous!.before) : moveOccurrence(before, action)
      if (after.occurredAt > Date.now()) throw new Error('目标时间在未来')
      validateEntity({ ...before, ...after })
      plan.changes.push({ before, after, details })
    } catch (error) {
      plan.problems.push(label + '：' + (error instanceof Error ? error.message : '时间无效'))
    }
  }
  const deltas = new Map<string, Amounts>()
  for (const { before, after, details } of plan.changes) {
    for (const [date, ml] of [
      [before.date, -before.amountMl],
      [after.date, after.amountMl],
    ] as const) {
      const sum = deltas.get(date) ?? emptyAmounts()
      countAmount(sum, ml, details?.beverage)
      deltas.set(date, sum)
    }
  }
  const { plans } = await readPlans(tx, profile)
  for (const [date, delta] of [...deltas].sort(([a], [b]) => a.localeCompare(b))) {
    const past = await dayAmounts(tx, profile, date)
    const before = evaluate(plans, date, past),
      after = evaluate(plans, date, {
        totalRecordedMl: past.totalRecordedMl + delta.totalRecordedMl,
        waterMl: past.waterMl + delta.waterMl,
        unknownMl: past.unknownMl + delta.unknownMl,
      })
    plan.days.push({
      date,
      before: before.totalRecordedMl,
      after: after.totalRecordedMl,
      goal: before.goalMl,
      evaluations: { before, after },
    })
  }
  return plan
}
