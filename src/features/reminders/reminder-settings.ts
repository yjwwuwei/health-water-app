import { reasons } from '../../core/reminder-rhythm'
import { errorMessage } from '../../core/error'
import { sameReminder } from '../../core/onboarding'
import type { Profile, ReminderConfig } from '../../core/types'
import {
  configureReminders,
  reminderStatus,
  requestNotifications,
  type NativeReminderStatus,
} from '../../platform/reminders'

const native = { read: reminderStatus, request: requestNotifications, configure: configureReminders }
type Driver = typeof native
export async function lockReminders<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return Promise.reject(new Error('当前系统无法协调提醒设置，请更新 WebView 后重试'))
  return await navigator.locks.request('health-water:reminder-settings', work)
}
export function reminderSummary(s: NativeReminderStatus, wanted: ReminderConfig) {
  if ((s.history?.pausedUntil ?? 0) > Date.now())
    return '已暂停至 ' + new Date(s.history!.pausedUntil).toLocaleString('zh-CN')
  if (s.dirty) return '作息已保存，执行摘要等待协调'
  if (s.reason === 'MEDICAL') return reasons.MEDICAL
  if (!wanted.enabled && !s.enabled) return '提醒已关闭'
  if (s.permission !== 'granted')
    return s.runtimeGranted ? '系统通知或提醒渠道已关闭，可到系统设置中开启' : '尚未获得通知权限'
  const reason = s.reason && reasons[s.reason]
  if (s.enabled && wanted.enabled && s.nextAt && s.pendingAlarm)
    return (
      (reason && s.reason !== 'WAIT' ? reason + '。' : '') +
      '下次预计约在 ' +
      new Date(s.nextAt).toLocaleString('zh-CN')
    )
  return reason || '提醒尚未生效，请重新检查设置'
}
export async function syncReminder(
  config: ReminderConfig | null,
  profile: Profile,
  day: string,
  driver: Driver = native,
) {
  let s = await driver.read()
  // A legacy installation can have a native schedule without a preference row. Viewing it is read-only.
  if (!config) {
    if (s.enabled && s.config && s.profile === profile && s.permission === 'granted' && !s.pendingAlarm) {
      await driver.configure(s.config, profile, s.goalMetDay ?? '')
      s = await driver.read()
    }
    return s
  }
  if (
    (!s.enabled && !config.enabled && !s.pendingAlarm && !s.nextAt) ||
    (config.enabled && s.permission !== 'granted')
  )
    return s
  if (
    !s.config ||
    !sameReminder(s.config, config) ||
    s.profile !== profile ||
    s.goalMetDay !== day ||
    (!config.enabled && (s.pendingAlarm || s.nextAt)) ||
    (config.enabled && (!s.nextAt || !s.pendingAlarm))
  ) {
    await driver.configure(config, profile, day)
    s = await driver.read()
  }
  return s
}
// The database is authoritative. Callers serialize native + IDB changes across windows using a Web Lock.
// After a crash the next foreground read reconciles the native schedule from the committed preferences.
export async function changeReminder(
  input: {
    expected: ReminderConfig
    next: ReminderConfig
    profile: Profile
    day: string
    verify: () => Promise<void>
    rememberPrevious: () => Promise<void>
    persist: () => Promise<void>
    reconcileCommitted?: () => Promise<NativeReminderStatus>
    authoritative: () => Promise<{ config: ReminderConfig; profile: Profile; day: string }>
  },
  driver: Driver = native,
) {
  const { expected, next, profile, day } = input
  if (!next.rhythm && next.start >= next.end) throw new Error('清醒时段的结束时间需要晚于开始时间')
  await input.verify()
  if (next.enabled) {
    let s = await driver.read()
    if (!s.runtimeGranted && !expected.enabled) {
      await driver.request()
      s = await driver.read()
    }
    if (s.permission !== 'granted')
      throw new Error(
        s.runtimeGranted ? '系统通知或提醒渠道已关闭，可到系统设置中开启' : '通知权限未开启，仍可继续记录',
      )
  }
  await input.verify()
  await input.rememberPrevious()
  if (input.reconcileCommitted) {
    try {
      await input.persist()
    } catch (error) {
      try {
        await input.reconcileCommitted()
      } catch {
        throw new Error('提醒保存及系统补偿均未确认，请重开设置。' + errorMessage(error))
      }
      throw error
    }
    try {
      const actual = await input.reconcileCommitted()
      if (actual.enabled !== next.enabled) throw new Error('执行开关未确认')
    } catch (error) {
      throw new Error('本机偏好已保存，系统执行等待协调。' + errorMessage(error), { cause: error })
    }
    return
  }
  try {
    await driver.configure(next, profile, day)
    const s = await driver.read()
    if (
      s.enabled !== next.enabled ||
      !s.config ||
      !sameReminder(s.config, next) ||
      (next.enabled && (s.permission !== 'granted' || !s.nextAt || !s.pendingAlarm))
    )
      throw new Error('原生提醒计划未确认')
    await input.verify()
    await input.persist()
  } catch (error) {
    try {
      const current = await input.authoritative()
      await driver.configure(current.config, current.profile, current.day)
    } catch {
      throw new Error('提醒保存未确认，系统计划也未能核对；请返回设置重试。' + errorMessage(error))
    }
    throw error
  }
}
