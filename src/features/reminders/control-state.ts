import { ledger } from '../../app/services'
import { sameReminder } from '../../core/onboarding'
import { decideRhythm, emptyHistory, scheduleOf } from '../../core/reminder-rhythm'
import { DEFAULT_REMINDER, type Profile } from '../../core/types'
import { reminderStatus } from '../../platform/reminders'
import { lockInputs } from '../../platform/rhythm'

export async function readControl(profile: Profile, native: boolean) {
  const read = async () => {
    const now = Date.now()
    const view = await ledger.reminderView(profile, now)
    const status = native ? await reminderStatus() : undefined
    const bound = !!status && status.scope === view.facts.scope
    const config = view.saved ?? (bound ? status?.config : undefined) ?? DEFAULT_REMINDER
    const synced = !!(bound && !status?.dirty && status?.config && sameReminder(config, status.config))
    const candidate = decideRhythm({
      now,
      zone: view.zone,
      generation: status?.generation ?? 0,
      enabled: config.enabled,
      permission: true,
      channel: true,
      rhythm: scheduleOf(config),
      interval: config.intervalMinutes,
      facts: view.facts,
      history: bound && status?.history ? status.history : emptyHistory,
    })
    return { view, status, bound, synced, config, candidate, now }
  }
  return native ? lockInputs(read) : read()
}
export type ControlSnapshot = Awaited<ReturnType<typeof readControl>>

export async function verifyControl(snapshot: ControlSnapshot) {
  const current = await ledger.reminderView(snapshot.view.binding.ownerProfileId)
  if (current.facts.scope !== snapshot.view.facts.scope) throw new Error('资料已切换，请重新打开控制中心')
  return current
}
