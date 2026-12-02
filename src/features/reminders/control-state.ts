import { ledger } from '../../app/services'
import { sameReminder } from '../../core/onboarding'
import { decideRhythm, emptyHistory, quietNow, scheduleOf, validGuard } from '../../core/reminder-rhythm'
import { DEFAULT_REMINDER, type Profile } from '../../core/types'
import { reconcileExecution } from '../../application/reminder-execution'
import type { ControlCommand } from '../../core/reminder-control'
import { lockReminders } from './reminder-settings'
import { errorMessage } from '../../core/error'
import { reminderPlugin, reminderStatus } from '../../platform/reminders'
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
      enabled: true,
      permission: true,
      channel: true,
      guard: config.guard,
      rhythm: scheduleOf(config),
      interval: config.intervalMinutes,
      facts: view.facts,
      history: bound && status?.history ? status.history : emptyHistory,
    })
    const quiet = candidate.reason === 'VERSION' ? undefined : quietNow(scheduleOf(config), now, view.zone)
    return { view, status, bound, synced, config, candidate, quiet, now }
  }
  return native ? lockInputs(read) : read()
}
export type ControlSnapshot = Awaited<ReturnType<typeof readControl>>

export async function verifyControl(snapshot: ControlSnapshot) {
  const current = await ledger.reminderView(snapshot.view.binding.ownerProfileId)
  if (current.facts.scope !== snapshot.view.facts.scope) throw new Error('资料已切换，请重新打开控制中心')
  return current
}

export async function executeControl(s: ControlSnapshot, command: ControlCommand, active: () => boolean) {
  return lockInputs(async () => {
    await verifyControl(s)
    if (!active()) throw new Error('控制中心已退出')
    const receipt = await reminderPlugin.control(command)
    const read = await reminderStatus()
    if (
      read.scope !== command.scope ||
      read.generation !== command.generation ||
      read.dirty ||
      !read.control ||
      read.control.revision !== receipt.revision ||
      !!read.nextAt !== read.pendingAlarm
    )
      throw new Error('命令已提交，当前原生状态未确认，请刷新')
    window.dispatchEvent(new Event('water-reminder-control'))
    return '原生控制已确认'
  })
}

export async function saveGuard(
  s: ControlSnapshot,
  guard: { cooldownMinutes: number; dailyLimit: number },
  active: () => boolean,
) {
  if (!validGuard(guard)) throw new Error('防打扰设置超出范围')
  return lockReminders(async () => {
    const current = await verifyControl(s)
    if (!active()) throw new Error('控制中心已退出')
    if (
      !current.saved &&
      s.status &&
      !sameReminder((await reminderStatus()).config ?? DEFAULT_REMINDER, s.config)
    )
      throw new Error('原生作息已变化，请重新预览')
    await ledger.saveReminderSettings(s.view.binding, s.view.saved, {
      ...s.config,
      guard,
      revision: (s.config.revision ?? 0) + 1,
    })
    if (!s.status) return '本机防打扰偏好已保存，网页仅供预览'
    try {
      const actual = await reconcileExecution(ledger, s.view.binding.ownerProfileId)
      if (
        actual.config?.guard?.cooldownMinutes !== guard.cooldownMinutes ||
        actual.config?.guard?.dailyLimit !== guard.dailyLimit
      )
        throw new Error('防打扰规则未确认')
    } catch (error) {
      throw new Error('偏好已保存，原生执行等待核对。' + errorMessage(error), {cause: error})
    }
    return '防打扰规则已保存并经原生回读'
  })
}
