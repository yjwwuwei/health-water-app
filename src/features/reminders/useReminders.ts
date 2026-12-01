import { capabilities } from '../../app/capabilities'
import { useEffect, useState } from 'react'
import { DEFAULT_REMINDER, type Profile, type ReminderConfig } from '../../core/types'
import { sameReminder, type HabitView } from '../../core/onboarding'
import { ledger as repo } from '../../app/services'
import { errorMessage } from '../../core/error'
import { localDate } from '../../core/dates'
import type { ProfileBinding } from '../../core/drink-contract'
import { changeReminder, lockReminders, reminderSummary, syncReminder } from './reminder-settings'

async function authoritative() {
  const key = capabilities().localEdition ? 'binding:vnext-local' : 'binding:v3'
  const owner = await repo.setting<ProfileBinding | null>(key, null)
  if (!owner) throw new Error('尚未读取当前资料')
  const profile = owner.ownerProfileId,
    today = localDate()
  const [config, goal, rows] = await Promise.all([
    repo.setting('reminders', DEFAULT_REMINDER),
    repo.goal(profile, today),
    repo.days(profile, today, today),
  ])
  return { profile, config, day: goal !== null && (rows[0]?.totalMl ?? 0) >= goal ? today : '' }
}
export function useReminders(
  ready: boolean,
  reminders: ReminderConfig,
  profile: Profile,
  goal: number | null,
  total: number,
  today: string,
  resumeRevision: number,
) {
  const [reminderMessage, setReminderMessage] = useState('')
  const met = goal !== null && total >= goal
  useEffect(() => {
    if (!ready || !capabilities().reminders) return
    let active = true
    void lockReminders(async () => {
      if (!active) return
      const current = await authoritative()
      if (!active || current.profile !== profile) return
      const status = await syncReminder(current.config, profile, current.day)
      if (active) setReminderMessage(reminderSummary(status, current.config))
    }).catch((e) => {
      if (active) setReminderMessage(errorMessage(e))
    })
    return () => {
      active = false
    }
  }, [
    ready,
    profile,
    reminders.enabled,
    reminders.start,
    reminders.end,
    reminders.intervalMinutes,
    met,
    today,
    resumeRevision,
  ])
  async function updateReminders(
    next: ReminderConfig,
    habit?: { view: HabitView; id: string; active: () => boolean },
  ) {
    if (!capabilities().reminders) throw new Error('此设备没有可用的原生提醒')
    const expected = habit?.view.reminders ?? reminders
    const binding = habit?.view.binding ?? (await repo.currentBinding(profile))
    await lockReminders(async () => {
      const current = await authoritative()
      const verify = async () => {
        const b = await repo.currentBinding(profile)
        if (
          b.profileGeneration !== binding.profileGeneration ||
          !sameReminder(await repo.setting('reminders', DEFAULT_REMINDER), expected)
        )
          throw new Error('资料或提醒设置已变化，请重新确认')
        if (habit) {
          const v = await repo.onboarding(binding)
          if (
            !habit.active() ||
            v.revision !== habit.view.revision ||
            v.ledgerId !== habit.view.ledgerId ||
            v.imports !== habit.view.imports
          )
            throw new Error('入门设置已退出或资料已更新，请重新查看')
        }
      }
      await changeReminder({
        expected,
        next,
        profile,
        day: current.day,
        verify,
        authoritative,
        persist: () =>
          habit
            ? repo.saveOnboarding(habit.view, habit.id, { kind: 'enable' })
            : repo.saveReminderSettings(binding, expected, next),
      })
    })
  }
  return { reminderMessage, updateReminders }
}
