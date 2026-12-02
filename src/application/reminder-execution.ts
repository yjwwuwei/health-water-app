import type { RepositoryPort } from './repository-port'
import type { Profile } from '../core/types'
import { sameReminder } from '../core/onboarding'
import { lockInputs, rhythmBridge, type RhythmBridge } from '../platform/rhythm'

// The same lock covers invalidation → IDB commit in every participating window.
// On a process exit the OS releases the lock. A dirty native snapshot stays silent.
export async function reconcileExecution(
  repo: RepositoryPort,
  profile: Profile,
  bridge: RhythmBridge = rhythmBridge,
  lock = lockInputs,
) {
  return lock(async () => {
    try {
      const before = await bridge.status()
      const view = await repo.reminderView(profile)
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
        await bridge.invalidate()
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
      if (
        after.dirty ||
        after.scope !== view.facts.scope ||
        !after.config ||
        !sameReminder(after.config, config) ||
        after.enabled !== config.enabled ||
        !!after.nextAt !== after.pendingAlarm ||
        ((!config.enabled || view.facts.hold || after.permission !== 'granted') && after.pendingAlarm) ||
        (config.enabled &&
          !after.pendingAlarm &&
          (!after.reason || after.reason === 'WAIT' || after.reason === 'DUE'))
      )
        throw new Error('系统作息和实际闹钟未确认')
      return after
    } catch (error) {
      await bridge.invalidate()
      throw error
    }
  })
}
