import type { RepositoryPort } from './repository-port'
import { ReminderScopeChanged } from '../core/error'
import type { ReminderView } from '../data/reminder-rhythm'
import type { NativeReminderStatus } from '../platform/reminders'
import type { Profile, ReminderConfig } from '../core/types'
import { sameReminder } from '../core/onboarding'
import { lockInputs, rhythmBridge, type RhythmBridge } from '../platform/rhythm'

export function matchesExecution(after: NativeReminderStatus, view: ReminderView, config: ReminderConfig) {
  return (
    !after.dirty &&
    after.scope === view.facts.scope &&
    !!after.config &&
    sameReminder(after.config, config) &&
    after.enabled === config.enabled &&
    !!after.nextAt === after.pendingAlarm &&
    !(after.pendingAlarm && (!config.enabled || view.facts.hold || after.permission !== 'granted')) &&
    !(
      config.enabled &&
      !after.pendingAlarm &&
      (!after.reason || after.reason === 'WAIT' || after.reason === 'DUE')
    )
  )
}

// The same lock covers invalidation → IDB commit in every participating window.
// On a process exit the OS releases the lock. A dirty native snapshot stays silent.
export async function reconcileExecution(
  repo: RepositoryPort,
  target: Profile | ReminderView,
  bridge: RhythmBridge = rhythmBridge,
  lock = lockInputs,
) {
  return lock(async () => {
    try {
      const profile = typeof target === 'string' ? target : target.binding.ownerProfileId
      const view = await repo.reminderView(profile)
      if (typeof target !== 'string' && target.facts.scope !== view.facts.scope)
        throw new ReminderScopeChanged()
      const before = await bridge.status()
      const config = view.saved ?? before.config
      if (!config) throw new Error('无法读取原作息')
      if (
        !view.saved &&
        !before.enabled &&
        !before.dirty &&
        !before.pendingAlarm &&
        !view.facts.scope.startsWith('binding:vnext-local/')
      )
        return before
      if (!view.saved && before.enabled && before.profile !== profile) {
        throw new Error('原提醒属于其他资料，请确认当前作息')
      }
      // An active/future medical plan has already reserved an off preference in IDB.
      if (view.facts.hold && config.enabled) throw new Error('医嘱保护等待协调')
      await bridge.applyRhythm({
        config,
        facts: view.facts,
        profile,
        fence: before.fence ?? -1,
        goalMetDay: view.facts.days[view.date] === 'reached' ? view.date : '',
      })
      const after = await bridge.status()
      if (!matchesExecution(after, view, config)) throw new Error('系统作息和实际闹钟未确认')
      return after
    } catch (error) {
      if (!(error instanceof ReminderScopeChanged)) await bridge.invalidate()
      throw error
    }
  })
}
