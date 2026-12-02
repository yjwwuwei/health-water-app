import type { ReminderConfig, Profile } from '../core/types'
import type { RhythmFacts } from '../core/reminder-rhythm'
import { nativeAndroid, reminderPlugin, type NativeReminderStatus } from './reminders'

export const rhythmDevice = nativeAndroid
export interface RhythmBridge {
  status(): Promise<NativeReminderStatus>
  invalidate(): Promise<void>
  applyRhythm(options: {
    config: ReminderConfig
    facts: RhythmFacts
    fence: number
    profile: Profile
    goalMetDay: string
  }): Promise<NativeReminderStatus>
}
export const rhythmBridge: RhythmBridge = reminderPlugin
export async function lockInputs<T>(work: () => Promise<T>) {
  if (!navigator.locks) throw new Error('系统无法协调执行摘要，请更新 WebView')
  return navigator.locks.request('health-water:reminder-inputs', work)
}
export function withWriteFence<T>(
  affectsReminders: boolean,
  work: () => Promise<T>,
  checkOwner?: () => Promise<void>,
) {
  if (!affectsReminders || !rhythmDevice) return work()
  return lockInputs(async () => {
    await checkOwner?.()
    await rhythmBridge.invalidate()
    return work()
  })
}
