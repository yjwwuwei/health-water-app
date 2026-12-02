import { ReminderScopeChanged } from '../core/error'
import { canonical, equal } from '../core/backup'
import { localDate, shiftDate } from '../core/dates'
import type { ProfileBinding } from '../core/drink-contract'
import { evaluate, medicalHold } from '../core/plans'
import { validateRhythm, type DayGate, type Rhythm, type RhythmFacts } from '../core/reminder-rhythm'
import type { Profile, ReminderConfig } from '../core/types'
import type { Reading } from './backup-plan'
import { dayAmounts, readPlans, type PlanWriter } from './goal-plans'

export interface ReminderView {
  binding: ProfileBinding
  saved: ReminderConfig | null
  facts: RhythmFacts
  date: string
  zone: string
}
export async function readReminderView(
  tx: Reading,
  bindingKey: string,
  profile: Profile,
  now: number,
  zone: string,
): Promise<ReminderView> {
  const meta = tx.objectStore('meta')
  const [owner, identity, stored, state] = await Promise.all([
    meta.get(bindingKey),
    meta.get('vnext:identity'),
    meta.get('reminders'),
    readPlans(tx, profile),
  ])
  const binding = owner?.value as ProfileBinding | undefined
  if (!binding) throw new Error('作息资料绑定缺失')
  if (binding.ownerProfileId !== profile) throw new ReminderScopeChanged()
  const date = localDate(now, zone)
  const days: Record<string, DayGate> = {}
  let lastRecordAt = 0
  await Promise.all(
    Array.from({ length: 8 }, async (_, index) => {
      const day = shiftDate(date, index - 1)
      const rows = await tx.objectStore('entities').index('profile-date').getAll([profile, day])
      for (const row of rows)
        if (row.kind === 'entry' && !row.deleted && row.occurredAt <= now)
          lastRecordAt = Math.max(lastRecordAt, row.occurredAt)
      if (index === 0) return
      const result = evaluate(state.plans, day, await dayAmounts(tx, profile, day, rows))
      days[day] =
        result.mode === 'medical'
          ? 'medical'
          : result.reached
            ? 'reached'
            : result.mode === 'target' && !result.complete
              ? 'unknown'
              : 'open'
    }),
  )
  return {
    binding,
    saved: (stored?.value as ReminderConfig) ?? null,
    date,
    zone,
    facts: {
      revision: 1,
      scope: [bindingKey, identity?.value ?? 'legacy', profile, binding.profileGeneration].join('/'),
      hold: medicalHold(state.plans, date),
      days,
      lastRecordAt,
    },
  }
}
export async function storeRhythm(
  tx: PlanWriter,
  key: string,
  view: ReminderView,
  baseline: ReminderConfig,
  rhythm: Rhythm,
  intervalMinutes: number,
  commandId: string,
  now: number,
  zone: string,
) {
  validateRhythm(rhythm, intervalMinutes)
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(commandId)) throw new Error('作息命令标识无效')
  const fresh = await readReminderView(tx, key, view.binding.ownerProfileId, now, zone)
  if (!equal(view.binding, fresh.binding) || fresh.facts.scope !== view.facts.scope)
    throw new Error('资料已变化，请重新预览')
  const meta = tx.objectStore('meta')
  const receipts = ((await meta.get('rhythm:receipts'))?.value ?? []) as { id: string; signature: string }[]
  const signature = canonical([
    view.binding,
    view.saved,
    view.date,
    view.zone,
    view.facts,
    baseline,
    rhythm,
    intervalMinutes,
  ])
  const receipt = receipts.find((r) => r.id === commandId)
  if (receipt) {
    if (receipt.signature !== signature) throw new Error('作息命令标识重复')
    return
  }
  if (!equal(view, fresh) || (fresh.saved && !equal(baseline, fresh.saved)))
    throw new Error('作息、日期或资料已变化，请重新预览')
  if (fresh.facts.hold && baseline.enabled) throw new Error('医嘱计划已暂停普通提醒')
  if (baseline.rhythm && baseline.rhythm.version !== 1) throw new Error('无法覆写未知作息版本')
  if (!(await meta.getKey('rhythm:original'))) await meta.put({ key: 'rhythm:original', value: baseline })
  await meta.put({
    key: 'reminders',
    value: { ...baseline, intervalMinutes, rhythm, revision: (baseline.revision ?? 0) + 1 },
  })
  await meta.put({ key: 'rhythm:receipts', value: [...receipts.slice(-15), { id: commandId, signature }] })
}
