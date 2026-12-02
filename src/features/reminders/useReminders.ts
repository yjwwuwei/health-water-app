import { reconcileExecution } from '../../application/reminder-execution'
import { rhythmDevice } from '../../platform/rhythm'
import { capabilities } from '../../app/capabilities'
import { useEffect, useState } from 'react'
import { DEFAULT_REMINDER, type Profile, type ReminderConfig } from '../../core/types'
import { sameReminder, type HabitView } from '../../core/onboarding'
import { ledger as repo } from '../../app/services'
import { errorMessage } from '../../core/error'
import { localDate } from '../../core/dates'
import { reminderStatus } from '../../platform/reminders'
import type { ProfileBinding } from '../../core/drink-contract'
import { changeReminder, lockReminders, reminderSummary, syncReminder } from './reminder-settings'

async function authoritative() {
  const key = capabilities().localEdition ? 'binding:vnext-local' : 'binding:v3'
  const owner = await repo.setting<ProfileBinding | null>(key, null)
  if (!owner) throw new Error('尚未读取当前资料')
  const profile = owner.ownerProfileId,
    today = localDate()
  const [config, evaluation] = await Promise.all([
    repo.setting<ReminderConfig | null>('reminders', null),
    repo.evaluateDay(profile, today),
  ])
  return { profile, config, day: evaluation.reached ? today : '' }
}
export function useReminders(
  ready: boolean,
  reminders: ReminderConfig,
  profile: Profile,
  met: boolean,
  today: string,
  resumeRevision: number,
) {
  const [reminderMessage, setReminderMessage] = useState('')
  const [nativeOnly, setNativeOnly] = useState<ReminderConfig>()
  useEffect(() => {
    if (!ready || !capabilities().reminders) return
    let active = true
    const modern = rhythmDevice
    const refresh = () =>
      void lockReminders(async () => {
        if (!active) return
        let status: Awaited<ReturnType<typeof reminderStatus>>, saved: ReminderConfig | null
        if (modern) {
          status = await reconcileExecution(repo, profile)
          saved = await repo.setting<ReminderConfig | null>('reminders', null)
        } else {
          const current = await authoritative()
          if (!active || current.profile !== profile) return
          saved = current.config
          status = await syncReminder(saved, profile, current.day)
        }
        if (active) {
          if (modern) window.dispatchEvent(new Event('water-reminder-synced'))
          setNativeOnly(saved ? undefined : status.config)
          setReminderMessage(reminderSummary(status, saved ?? status.config ?? DEFAULT_REMINDER))
        }
      }).catch((e) => {
        if (active) setReminderMessage('系统提醒等待协调。' + errorMessage(e))
      })
    refresh()
    window.addEventListener('water-reminder-control', refresh)
    const unsubscribe = modern ? repo.subscribe(refresh) : undefined
    return () => {
      window.removeEventListener('water-reminder-control', refresh)
      unsubscribe?.()
      active = false
    }
  }, [
    ready,
    profile,
    reminders.revision,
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
    const expected = habit?.view.reminders ?? nativeOnly ?? reminders
    if (expected.rhythm && !capabilities().localEdition) throw new Error('请使用新版作息设置')
    const binding = habit?.view.binding ?? (await repo.currentBinding(profile))
    await lockReminders(async () => {
      const current = await authoritative()
      const verify = async () => {
        if (next.enabled && (await repo.medicalHold())) throw new Error('医嘱计划已暂停普通提醒')
        const b = await repo.currentBinding(profile)
        const stored = await repo.setting<ReminderConfig | null>('reminders', null)
        const previous = stored ?? (await reminderStatus()).config
        if (
          b.profileGeneration !== binding.profileGeneration ||
          !previous ||
          !sameReminder(previous, expected)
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
        reconcileCommitted: rhythmDevice ? () => reconcileExecution(repo, profile) : undefined,
        expected,
        next,
        profile,
        day: current.day,
        verify,
        rememberPrevious: async () => {
          // Before mutating the native schedule, persist its verified previous state once. After a
          // process stop either that baseline or the final atomic preference remains authoritative.
          if (!current.config) await repo.saveReminderSettings(binding, null, expected)
        },
        authoritative: async () => {
          const latest = await authoritative()
          if (!latest.config) throw new Error('提醒偏好无法读取')
          return { ...latest, config: latest.config }
        },
        persist: () =>
          habit
            ? repo.saveOnboarding(habit.view, habit.id, { kind: 'enable' })
            : repo.saveReminderSettings(binding, expected, next),
      })
    })
  }
  return { reminderMessage, updateReminders, nativeOnly, displayReminders: nativeOnly ?? reminders }
}
