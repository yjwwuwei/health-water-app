import { Capacitor, registerPlugin } from '@capacitor/core'
import type { ReminderConfig, Profile } from '../core/types'
import type { RhythmFacts } from '../core/reminder-rhythm'
import type { NativeReminderStatus } from './reminders'

export const rhythmDevice = Capacitor.getPlatform() === 'android'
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
export const rhythmBridge = registerPlugin<RhythmBridge>('WaterReminders')
export async function lockInputs<T>(work: () => Promise<T>) {
  if (!navigator.locks) throw new Error('系统无法协调执行摘要，请更新 WebView')
  return navigator.locks.request('health-water:reminder-inputs', work)
}
export function withWriteFence<T>(affectsReminders: boolean, work: () => Promise<T>) {
  if (!affectsReminders || !rhythmDevice) return work()
  return lockInputs(async () => {
    await rhythmBridge.invalidate()
    return work()
  })
}
