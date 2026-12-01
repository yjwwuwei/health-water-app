import { fields } from './backup'
import { localDate, positiveMl, validDate } from './dates'
import type { Beverage, ProfileBinding } from './drink-contract'
import type { GoalPolicy } from './types'

export type PlanScope = 'water' | 'known'
export type PlanTerms =
  | { mode: 'target'; scope: PlanScope; amountMl: number; meaning: null }
  | { mode: 'paused'; scope: null; amountMl: null; meaning: null }
  | { mode: 'medical'; scope: PlanScope; amountMl: number | null; meaning: 'limit' | 'reference' | null }
export type PlanInput = PlanTerms & { date: string }
export type PlanRevision = PlanInput & {
  id: string
  revision: number
  zone: string
  changedAt: number
  deleted: boolean
}
export type TimelineItem = Omit<PlanRevision, 'scope'> & { scope: PlanScope | 'v3-total' | null }
export type PlanAction =
  | { kind: 'create'; input: PlanInput }
  | { kind: 'edit'; id: string; revision: number; input: PlanInput }
  | { kind: 'cancel'; id: string; revision: number }
export interface PlanCommand {
  id: string
  binding: ProfileBinding
  action: PlanAction
}
export interface Amounts {
  totalRecordedMl: number
  waterMl: number
  unknownMl: number
}
export function emptyAmounts(): Amounts {
  return { totalRecordedMl: 0, waterMl: 0, unknownMl: 0 }
}
export function countAmount(amounts: Amounts, ml: number, beverage?: Beverage) {
  amounts.totalRecordedMl += ml
  if (beverage === 'water') amounts.waterMl += ml
  if (!beverage || !['water', 'sparkling', 'tea', 'coffee', 'milk', 'other'].includes(beverage))
    amounts.unknownMl += ml
}
export function checkTerms(p: PlanInput) {
  if (!validDate(p.date)) throw new Error('计划生效日期无效')
  if (p.mode === 'paused' && p.scope === null && p.amountMl === null && p.meaning === null) return
  if (p.scope !== 'water' && p.scope !== 'known') throw new Error('计划统计口径无效')
  if (p.mode === 'target' && p.meaning === null) {
    positiveMl(p.amountMl)
    return
  }
  if (p.mode === 'medical') {
    if (p.amountMl === null && p.meaning === null) return
    if (p.amountMl !== null && (p.meaning === 'reference' || p.meaning === 'limit')) {
      positiveMl(p.amountMl)
      return
    }
  }
  throw new Error('计划模式、数量或参考值含义无效')
}
export function validateJournal(value: unknown): PlanRevision[] {
  if (!Array.isArray(value) || value.length > 20000) throw new Error('计划修订集合无效或过大')
  const latest = new Map<string, PlanRevision>()
  // A bulk restore frequently contains many revisions made during the same operation.
  const days = new Map<string, string>()
  function dayAt(time: number, zone: string) {
    const key = zone + '@' + time
    let day = days.get(key)
    if (day === undefined) {
      day = localDate(time, zone)
      days.set(key, day)
    }
    return day
  }
  for (const p of value as PlanRevision[]) {
    fields(p, 'id revision date zone changedAt mode scope amountMl meaning deleted')
    checkTerms(p)
    if (
      typeof p.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,120}$/.test(p.id) ||
      p.id.startsWith('goal-') ||
      typeof p.zone !== 'string' ||
      !p.zone ||
      !Number.isSafeInteger(p.changedAt) ||
      p.changedAt < 0 ||
      !Number.isFinite(new Date(p.changedAt).getTime()) ||
      typeof p.deleted !== 'boolean'
    )
      throw new Error('计划身份、时区或时间无效')
    const writtenDay = dayAt(p.changedAt, p.zone)
    const old = latest.get(p.id)
    if (
      p.date < writtenDay ||
      (old && (p.date === writtenDay || old.date <= writtenDay || old.date <= dayAt(p.changedAt, old.zone)))
    )
      throw new Error('计划修订试图改变已经生效的日期')
    if (
      p.revision !== (old?.revision ?? 0) + 1 ||
      old?.deleted ||
      (!old && p.deleted) ||
      (old && p.changedAt < old.changedAt)
    )
      throw new Error('计划修订不连续、回拨或复活了墓碑')
    if (
      old &&
      p.deleted &&
      (old.mode !== p.mode ||
        old.date !== p.date ||
        old.amountMl !== p.amountMl ||
        old.scope !== p.scope ||
        old.meaning !== p.meaning)
    )
      throw new Error('取消修订改变了原计划')
    latest.set(p.id, p)
  }
  return value as PlanRevision[]
}
export function timeline(legacy: GoalPolicy[], journal: PlanRevision[]): TimelineItem[] {
  const latest = new Map(journal.map((p) => [p.id, p]))
  const plans: TimelineItem[] = legacy
    .filter((g) => !g.deleted)
    .map((g) => ({
      id: g.id,
      revision: g.version,
      date: g.date,
      zone: '',
      changedAt: g.updatedAt,
      deleted: false,
      mode: 'target',
      scope: 'v3-total',
      amountMl: g.amountMl,
      meaning: null,
    }))
  for (const p of latest.values()) if (!p.deleted) plans.push(p)
  plans.sort((a, b) => a.date.localeCompare(b.date))
  if (plans.some((p, i) => i > 0 && p.date === plans[i - 1].date)) throw new Error('同一生效日期存在多个计划')
  return plans
}
export function policyOn(plans: TimelineItem[], date: string): TimelineItem | null {
  let lo = 0,
    hi = plans.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (plans[mid].date <= date) lo = mid + 1
    else hi = mid
  }
  return plans[lo - 1] ?? null
}
export function medicalHold(plans: TimelineItem[], today: string) {
  return (
    policyOn(plans, today)?.mode === 'medical' || plans.some((p) => p.date > today && p.mode === 'medical')
  )
}
export function evaluate(plans: TimelineItem[], date: string, amounts: Amounts) {
  const policy = policyOn(plans, date)
  const eligibleMl =
    policy?.scope === 'water'
      ? amounts.waterMl
      : policy?.scope === 'known'
        ? amounts.totalRecordedMl - amounts.unknownMl
        : amounts.totalRecordedMl
  const goalMl = policy?.mode === 'target' ? policy.amountMl : null
  const reached = goalMl !== null && eligibleMl >= goalMl
  const complete = amounts.unknownMl === 0 || policy?.scope === 'v3-total'
  return {
    ...amounts,
    date,
    policyId: policy?.id ?? null,
    revision: policy?.revision ?? null,
    mode: policy?.mode ?? ('record' as const),
    scope: policy?.scope ?? null,
    meaning: policy?.meaning ?? null,
    referenceMl: policy?.mode === 'medical' ? policy.amountMl : null,
    goalMl,
    eligibleMl,
    complete,
    reached,
  }
}
export type GoalEvaluation = ReturnType<typeof evaluate>
export interface PlanPreview {
  command: PlanCommand
  ledgerId: string
  guard: string
  today: string
  zone: string
  issuedAt: number
  revision: PlanRevision
  before: GoalEvaluation
  after: GoalEvaluation
  impacts: { date: string; before: GoalEvaluation; after: GoalEvaluation }[]
  until: string | null
  hold: boolean
}
export function planLabel(p: Pick<TimelineItem, 'mode' | 'amountMl' | 'meaning' | 'scope'> | null) {
  if (!p) return '仅记录'
  if (p.mode === 'paused') return '目标暂停'
  if (p.mode === 'medical')
    return (
      '医嘱记录' +
      (p.amountMl === null
        ? ''
        : ' · ' + (p.meaning === 'limit' ? '上限' : '参考值') + ' ' + p.amountMl + ' mL')
    )
  return (
    (p.scope === 'water' ? '白水目标' : p.scope === 'v3-total' ? '饮品总量目标' : '已知非酒精饮品目标') +
    ' ' +
    p.amountMl +
    ' mL'
  )
}
export function evaluationLabel(e: GoalEvaluation) {
  const name =
    e.mode === 'record'
      ? '仅记录'
      : planLabel({ mode: e.mode, scope: e.scope, amountMl: e.goalMl ?? e.referenceMl, meaning: e.meaning })
  const counted = e.scope ? ' · 计入 ' + e.eligibleMl + ' mL' : ''
  const unknown = e.unknownMl
    ? ' · 饮品未知 ' +
      e.unknownMl +
      ' mL' +
      (e.scope === 'v3-total' ? '（按旧口径计入）' : e.scope ? '（未计入）' : '')
    : ''
  const coverage = e.mode === 'medical' ? (e.scope === 'water' ? ' · 仅白水' : ' · 全部已知非酒精饮品') : ''
  return name + counted + coverage + unknown + (e.reached ? ' · 已记录的计入量达到目标' : '')
}
