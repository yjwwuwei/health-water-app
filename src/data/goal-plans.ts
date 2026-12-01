import { canonical, equal, fields } from '../core/backup'
import { localDate } from '../core/dates'
import {
  checkTerms,
  countAmount,
  emptyAmounts,
  evaluate,
  medicalHold,
  timeline,
  validateJournal,
  type PlanCommand,
  type PlanPreview,
  type PlanRevision,
} from '../core/plans'
import type { Entity, GoalPolicy, Profile } from '../core/types'
import type { EntryDetails } from '../core/drink-contract'
import type { Reading } from './backup-plan'
import type { IDBPTransaction } from 'idb'
import type { WaterDB, stores } from './database'
import { detailKey } from './local-details'

export type PlanWriter = IDBPTransaction<WaterDB, typeof stores, 'readwrite'>
export const planKey = 'goal-plans:v1:guest'
export async function readJournal(tx: Reading) {
  const raw = await tx.objectStore('meta').get(planKey)
  return raw ? validateJournal(raw.value) : []
}
export async function readPlans(tx: Reading, profile: Profile) {
  const [legacy, journal] = await Promise.all([
    tx.objectStore('entities').index('profile-kind').getAll([profile, 'goal']) as Promise<GoalPolicy[]>,
    profile === 'guest' ? readJournal(tx) : [],
  ])
  return { legacy, journal, plans: timeline(legacy, journal) }
}
export async function dayAmounts(tx: Reading, profile: Profile, date: string, rows?: Entity[]) {
  const active = (
    rows ?? (await tx.objectStore('entities').index('profile-date').getAll([profile, date]))
  ).filter((e) => !e.deleted && e.kind !== 'goal')
  const beverages = await Promise.all(
    active.map((e) =>
      e.kind === 'entry' ? tx.objectStore('meta').get(detailKey(profile, e.id)) : undefined,
    ),
  )
  const amounts = emptyAmounts()
  active.forEach((e, i) =>
    countAmount(amounts, e.amountMl, (beverages[i]?.value as EntryDetails | undefined)?.beverage),
  )
  return amounts
}
export async function planDay(tx: Reading, profile: Profile, date: string) {
  const [state, amounts] = await Promise.all([readPlans(tx, profile), dayAmounts(tx, profile, date)])
  return evaluate(state.plans, date, amounts)
}
export async function previewPlan(
  tx: Reading,
  command: PlanCommand,
  issuedAt = Date.now(),
): Promise<PlanPreview> {
  const { action, binding, id } = command
  const meta = tx.objectStore('meta')
  const [state, owner, identity, imports] = await Promise.all([
    readPlans(tx, 'guest'),
    meta.get('binding:vnext-local'),
    meta.get('vnext:identity'),
    meta.count(IDBKeyRange.bound('backup-command:guest:', 'backup-command:guest:\uffff')),
  ])
  if (
    binding.ownerProfileId !== 'guest' ||
    !equal(owner?.value, binding) ||
    typeof identity?.value !== 'string'
  )
    throw new Error('资料或账本已变化，请重新预览')
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id) || id.startsWith('goal-')) throw new Error('操作标识无效')
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
    today = localDate(),
    now = Date.now()
  if (now < issuedAt || state.journal.some((p) => p.changedAt > now))
    throw new Error('设备时钟已回拨，请重新核对日期')
  const old = action.kind === 'create' ? undefined : state.journal.filter((p) => p.id === action.id).at(-1)
  if (
    action.kind !== 'create' &&
    (!old ||
      old.deleted ||
      old.revision !== action.revision ||
      old.date <= today ||
      old.date <= localDate(now, old.zone))
  )
    throw new Error('仅可修改未生效且版本一致的计划')
  if (action.kind === 'create' && state.journal.some((p) => p.id === id)) throw new Error('计划标识已使用')
  const input = action.kind === 'cancel' ? old! : action.input
  if (action.kind !== 'cancel') fields(input, 'date mode scope amountMl meaning')
  checkTerms(input)
  const first =
    action.kind === 'create' &&
    !state.journal.length &&
    !state.legacy.some((e) => !e.deleted || e.date === today)
  if (input.date < today || (input.date === today && !first)) throw new Error('调整应从明日或更晚生效')
  if (action.kind !== 'cancel' && state.legacy.some((e) => e.date === input.date))
    throw new Error('该日已有旧目标或墓碑')
  if (state.plans.some((p) => p.date === input.date && p.id !== old?.id))
    throw new Error('该日已有计划，请修改原计划')
  const revision: PlanRevision = {
    ...input,
    id: old?.id ?? id,
    revision: (old?.revision ?? 0) + 1,
    zone,
    changedAt: issuedAt,
    deleted: action.kind === 'cancel',
  }
  const all = [...state.journal, revision]
  validateJournal(all)
  const plans = timeline(state.legacy, all)
  const date = old && old.date < input.date ? old.date : input.date
  const last = old && old.date > input.date ? old.date : input.date
  const until = plans.find((p) => p.date > last)?.date ?? null
  const affected = new Set([
    date,
    last,
    ...plans.filter((p) => p.date >= date && p.date <= last).map((p) => p.date),
  ])
  const index = tx.objectStore('entities').index('profile-date')
  const range = IDBKeyRange.bound(['guest', date], ['guest', until ?? '\uffff'], false, until !== null)
  for (
    let cursor = await index.openKeyCursor(range, 'nextunique');
    cursor;
    cursor = await cursor.continue()
  ) {
    affected.add(cursor.key[1])
  }
  const dates = [...affected].sort()
  const snapshots = await Promise.all(
    dates.map(async (day) => {
      const rows = await tx.objectStore('entities').index('profile-date').getAll(['guest', day])
      if (rows.some((e) => e.kind !== 'goal' && e.updatedAt > now))
        throw new Error('受影响的记录晚于设备时钟，请核对回拨后再预览')
      const amounts = await dayAmounts(tx, 'guest', day, rows)
      return {
        facts: rows.map((e) => [e.id, e.version, e.deleted]),
        impact: {
          date: day,
          before: evaluate(state.plans, day, amounts),
          after: evaluate(plans, day, amounts),
        },
      }
    }),
  )
  const impacts = snapshots.map((s) => s.impact)
  return {
    command,
    ledgerId: identity.value,
    guard: canonical([state.legacy, state.journal, imports, snapshots]),
    today,
    zone,
    issuedAt,
    revision,
    impacts,
    before: impacts[0].before,
    after: impacts[0].after,
    until,
    hold: medicalHold(plans, today),
  }
}
export async function checkPlan(tx: Reading, p: PlanPreview) {
  const meta = tx.objectStore('meta')
  const [owner, identity, receipt] = await Promise.all([
    meta.get('binding:vnext-local'),
    meta.get('vnext:identity'),
    meta.get('plan-command:' + p.command.id),
  ])
  if (!equal(owner?.value, p.command.binding) || identity?.value !== p.ledgerId)
    throw new Error('资料或账本已变化')
  const signature = canonical([p.ledgerId, p.command])
  if (receipt) {
    if (receipt.value !== signature) throw new Error('同一操作不能更换载荷')
    return { done: true, signature }
  }
  if (!equal(await previewPlan(tx, p.command, p.issuedAt), p))
    throw new Error('计划、日期、资料或记录已变化，请重新预览')
  return { done: false, signature }
}
export async function writeJournal(tx: PlanWriter, journal: PlanRevision[]) {
  const meta = tx.objectStore('meta')
  if (!(await meta.getKey(planKey))) {
    const legacy = await tx.objectStore('entities').index('profile-kind').getAll(['guest', 'goal'])
    await tx
      .objectStore('backups')
      .add({ id: 'pre-goal-plans:guest', createdAt: Date.now(), payload: { legacy } })
  }
  await meta.put({ key: planKey, value: validateJournal(journal) })
}
export async function applyPlan(tx: PlanWriter, p: PlanPreview) {
  const verified = await checkPlan(tx, p)
  if (verified.done) return
  await writeJournal(tx, [...(await readJournal(tx)), p.revision])
  await tx.objectStore('meta').add({ key: 'plan-command:' + p.command.id, value: verified.signature })
}
