import { equal } from '../core/backup'
import { localDate } from '../core/dates'
import { assertPlanDates } from '../core/plan-backup'
import { medicalHold, policyOn, type PlanRevision } from '../core/plans'
import type { GoalPolicy } from '../core/types'
import { readPlans, readJournal, writeJournal, type PlanWriter } from './goal-plans'
import type { Reading, Pair, Fact } from './backup-plan'

export interface PlanChange {
  id: string
  before: PlanRevision[]
  after: PlanRevision[]
}
function byId(journal: PlanRevision[]) {
  const groups = new Map<string, PlanRevision[]>()
  for (const p of journal) {
    if (!groups.has(p.id)) groups.set(p.id, [])
    groups.get(p.id)!.push(p)
  }
  return groups
}
export async function importPlans(tx: Reading, incoming: PlanRevision[], rows: Pair<Fact>[]) {
  const { legacy, journal, plans: oldPlans } = await readPlans(tx, 'guest')
  const changes: PlanChange[] = []
  const existing = byId(journal),
    added: PlanRevision[] = []
  for (const [id, after] of byId(incoming)) {
    const before = existing.get(id) ?? []
    if (!before.slice(0, after.length).every((p, i) => equal(p, after[i])))
      throw new Error('同一计划存在分叉修订，请保留原文件')
    if (after.length <= before.length) continue
    if (before.length && after.at(-1)!.deleted)
      throw new Error('导入会取消本机计划且无法原 ID 撤回，请在我的计划中确认')
    changes.push({ id, before, after })
    added.push(...after.slice(before.length))
  }
  const legacyChanges = rows.map((r) => r.after.entity).filter((e): e is GoalPolicy => e.kind === 'goal')
  if (journal.length && legacyChanges.length) throw new Error('本机已使用新计划，旧目标冲突无法安全合并')
  const all = new Map(legacy.map((p) => [p.id, p]))
  legacyChanges.forEach((p) => all.set(p.id, p))
  const combined = [...journal, ...added],
    plans = assertPlanDates([...all.values()], combined)
  const today = localDate()
  if (
    changes.length &&
    (journal.length ||
      (await tx
        .objectStore('entities')
        .index('profile-date')
        .count(IDBKeyRange.bound(['guest', ''], ['guest', '\uffff']))))
  ) {
    const dates = new Set([...oldPlans, ...plans].filter((p) => p.date <= today).map((p) => p.date))
    for (const date of dates)
      if (!equal(policyOn(oldPlans, date), policyOn(plans, date)))
        throw new Error('导入将改写本机已经生效的计划，请在独立空白资料恢复')
  }
  return { changes, guard: [journal, legacy, today], hold: medicalHold(plans, today) }
}
export async function restorePlans(tx: Reading, changes: PlanChange[], rows: Pair<Fact>[]) {
  const { journal, legacy } = await readPlans(tx, 'guest'),
    groups = byId(journal)
  if (
    journal.length &&
    rows.some(
      (r) => r.after.entity.kind === 'goal' && !r.after.entity.deleted && r.after.entity.date <= localDate(),
    )
  )
    throw new Error('撤回会改写新计划账本的已生效旧目标，无法撤回整批')
  const revisions: PlanRevision[] = []
  for (const c of changes) {
    if (!equal(groups.get(c.id), c.after)) throw new Error('导入后目标计划已有修改，无法撤回整批')
    const now = c.after.at(-1)!,
      before = c.before.at(-1)
    if (now.deleted) continue
    if (
      now.date <= localDate() ||
      now.date <= localDate(Date.now(), now.zone) ||
      (before && before.date <= localDate())
    )
      throw new Error('计划已生效，无法撤回整批')
    if (Date.now() < now.changedAt) throw new Error('设备时钟已回拨，请重新核对日期')
    revisions.push({
      ...(before ?? now),
      revision: now.revision + 1,
      deleted: before?.deleted ?? true,
      changedAt: Date.now(),
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  }
  const plans = assertPlanDates(legacy, [...journal, ...revisions])
  return { revisions, hold: medicalHold(plans, localDate()) }
}
export async function appendImportPlans(tx: PlanWriter, changes: PlanChange[], incoming: PlanRevision[]) {
  if (!changes.length) return
  const prefix = new Map(changes.map((c) => [c.id, c.before.length]))
  const additions = incoming.filter((p) => p.revision > (prefix.get(p.id) ?? Infinity))
  await writeJournal(tx, [...(await readJournal(tx)), ...additions])
}
