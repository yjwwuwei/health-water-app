import { unwrap, type IDBPTransaction } from 'idb'
import { localDate, positiveMl } from '../core/dates'
import { validateCup, type ProfileBinding } from '../core/drink-contract'
import {
  onboardingKey,
  onboardingBirthKey,
  sameReminder,
  type HabitChoice,
  type HabitProgress,
  type HabitView,
} from '../core/onboarding'
import { DEFAULT_REMINDER, type Entity, type ReminderConfig } from '../core/types'
import { canonical, equal, importReceipt, type Reading } from './backup-plan'
import { checkId } from './backup-transactions'
import { cupKey, readCups } from './local-details'
import { type WaterDB, stores } from './database'
import { readPlans, dayAmounts } from './goal-plans'
import { medicalHold } from '../core/plans'

type Writer = IDBPTransaction<WaterDB, typeof stores, 'readwrite'>
// Optional eligibility reads share the migration transaction to see concurrent writers in order.
// Failure of this hint alone must not abort the user's migration.
function hint<T>(request: IDBRequest<T>) {
  return new Promise<T | undefined>((resolve) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = (event) => {
      event.preventDefault()
      resolve(undefined)
    }
  })
}
export async function newGuestDatabase(tx: Writer) {
  try {
    const keys = await hint(unwrap(tx.objectStore('meta')).getAllKeys(undefined, 3))
    if (keys?.length !== 2 || !keys.includes(onboardingBirthKey) || !keys.includes('vnext:identity'))
      return false
    const counts = await Promise.all(
      stores.filter((s) => s !== 'meta').map((s) => hint(unwrap(tx.objectStore(s)).count())),
    )
    return counts.every((n) => n === 0)
  } catch {
    return false
  }
}
const freshProgress: HabitProgress = { revision: 0, step: 'cup', closed: false }
async function state(tx: Reading, binding: ProfileBinding) {
  const meta = tx.objectStore('meta')
  const [owner, identity, migration, stored, imports] = await Promise.all([
    meta.get('binding:vnext-local'),
    meta.get('vnext:identity'),
    meta.get('migration-v3'),
    meta.get(onboardingKey),
    meta.count(IDBKeyRange.bound(importReceipt(''), importReceipt('\uffff'))),
  ])
  if (
    binding.ownerProfileId !== 'guest' ||
    !equal(owner?.value, binding) ||
    !migration ||
    typeof identity?.value !== 'string'
  )
    throw new Error('资料或账本已变化，请重新打开入门设置')
  const progress = stored ? (stored.value as HabitProgress) : freshProgress
  if (
    !progress ||
    !Number.isSafeInteger(progress.revision) ||
    progress.revision < 0 ||
    !['cup', 'goal', 'reminder', 'finished'].includes(progress.step) ||
    typeof progress.closed !== 'boolean'
  )
    throw new Error('入门进度无法读取，仍可继续记录')
  const born = (migration.value as { freshGuest?: boolean })?.freshGuest === true
  return { progress, imports, ledgerId: identity.value, invite: born && !progress.closed && !imports }
}
async function goals(tx: Reading, date: string) {
  const entities = tx.objectStore('entities')
  let cursor = await entities
    .index('profile-kind-date')
    .openCursor(IDBKeyRange.bound(['guest', 'goal', ''], ['guest', 'goal', '\uffff']), 'prev')
  while (cursor?.value.deleted) cursor = await cursor.continue()
  const goal = cursor ? { date: cursor.value.date, amountMl: cursor.value.amountMl } : null
  const goalTombstone = (await entities.get(['guest', 'goal-' + date]))?.deleted === true
  return { goal, goalTombstone }
}
export async function habitView(tx: Reading, binding: ProfileBinding): Promise<HabitView> {
  const date = localDate()
  const [s, cups, plan, reminders] = await Promise.all([
    state(tx, binding),
    readCups(tx, 'guest'),
    goals(tx, date),
    tx.objectStore('meta').get('reminders'),
  ])
  const [timeline, amounts] = await Promise.all([readPlans(tx, 'guest'), dayAmounts(tx, 'guest', date)])
  return {
    binding,
    ledgerId: s.ledgerId,
    imports: s.imports,
    revision: s.progress.revision,
    invite: s.invite,
    step: s.progress.step === 'finished' ? 'cup' : s.progress.step,
    date,
    cups,
    ...plan,
    planManaged: timeline.journal.length > 0,
    medicalHold: medicalHold(timeline.plans, date),
    goalRecordedMl: amounts.totalRecordedMl,
    goalZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    remindersStored: Boolean(reminders),
    reminders: (reminders?.value as ReminderConfig | undefined) ?? DEFAULT_REMINDER,
  }
}
async function saveCup(
  tx: Writer,
  old: HabitView,
  id: string,
  choice: Extract<HabitChoice, { kind: 'cup' | 'custom' }>,
) {
  const cups = await readCups(tx, 'guest')
  if (!equal(cups, old.cups)) throw new Error('杯型已被修改，请重新查看并选择')
  const selected =
    choice.kind === 'cup'
      ? cups.find((c) => c.id === choice.cupId && c.archivedAt === null)
      : validateCup({
          id,
          label: choice.label.trim(),
          capacityMl: choice.capacityMl,
          beverage: 'water',
          icon: 'glass',
          favorite: true,
          sortOrder: 0,
          archivedAt: null,
        })
  if (!selected || (choice.kind === 'custom' && cups.some((c) => c.id === selected.id)))
    throw new Error('杯型已变更，请重新选择')
  const ordered = [{ ...selected, favorite: true }, ...cups.filter((c) => c.id !== selected.id)].map(
    (c, sortOrder) => ({ ...c, sortOrder }),
  )
  if (!equal(ordered, cups)) await tx.objectStore('meta').put({ key: cupKey('guest'), value: ordered })
}
export async function saveHabit(
  tx: Writer,
  view: HabitView,
  id: string,
  choice: HabitChoice,
  put: (e: Entity) => Promise<void>,
) {
  checkId(id)
  const { progress, ledgerId, imports } = await state(tx, view.binding)
  if (ledgerId !== view.ledgerId || imports !== view.imports)
    throw new Error('资料已导入或账本已变化，请重新查看')
  const signature = canonical([view.binding, view.revision, choice])
  if (progress.last?.id === id) {
    if (progress.last.signature !== signature) throw new Error('重试的设置与原操作不一致')
    return
  }
  const step = progress.step === 'finished' ? 'cup' : progress.step
  if (progress.revision !== view.revision || step !== view.step)
    throw new Error('另一窗口已更新入门设置，请重新查看')
  const expected =
    choice.kind === 'skip'
      ? choice.step
      : choice.kind === 'custom'
        ? 'cup'
        : choice.kind === 'enable'
          ? 'reminder'
          : choice.kind
  if (expected !== 'finish' && expected !== step) throw new Error('入门步骤已变化，请重新查看')
  if (choice.kind === 'cup' || choice.kind === 'custom') await saveCup(tx, view, id, choice)
  if (choice.kind === 'goal') {
    if (
      choice.date !== view.date ||
      choice.date !== localDate() ||
      view.goalZone !== Intl.DateTimeFormat().resolvedOptions().timeZone
    )
      throw new Error('本地日期已变化，请重新确认生效日期')
    const plan = await goals(tx, choice.date)
    if (
      (await readPlans(tx, 'guest')).journal.length ||
      (await dayAmounts(tx, 'guest', choice.date)).totalRecordedMl !== view.goalRecordedMl
    )
      throw new Error('计划或当天记录已变化，请重新确认')
    if (plan.goal || plan.goalTombstone || view.goal || view.goalTombstone)
      throw new Error('已有目标计划或同日删除记录，请到设置查看')
    await put({
      kind: 'goal',
      id: 'goal-' + choice.date,
      profile: 'guest',
      date: choice.date,
      amountMl: positiveMl(choice.amountMl),
      updatedAt: Date.now(),
      version: 1,
      deleted: false,
    })
  }
  if (choice.kind === 'enable') {
    if (medicalHold((await readPlans(tx, 'guest')).plans, localDate()))
      throw new Error('医嘱计划已暂停普通提醒')
    const current = (await tx.objectStore('meta').get('reminders'))?.value as ReminderConfig | undefined
    if (!sameReminder(current ?? DEFAULT_REMINDER, view.reminders))
      throw new Error('提醒设置已变化，请重新确认')
    await tx
      .objectStore('meta')
      .put({
        key: 'reminders',
        value: {
          ...view.reminders,
          ...(view.reminders.rhythm ? { revision: (view.reminders.revision ?? 0) + 1 } : {}),
          enabled: true,
        },
      })
  }
  const next =
    choice.kind === 'finish' || step === 'reminder' ? 'finished' : step === 'cup' ? 'goal' : 'reminder'
  const saved: HabitProgress = {
    revision: progress.revision + 1,
    step: next,
    closed: progress.closed || next === 'finished',
    last: { id, signature },
  }
  await tx.objectStore('meta').put({ key: onboardingKey, value: saved })
}
