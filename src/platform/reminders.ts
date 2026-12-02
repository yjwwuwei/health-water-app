import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Profile, ReminderConfig } from '../core/types'
import type { RhythmBridge } from './rhythm'
interface ReminderPlugin {
  addListener(
    name: 'settingsReturned',
    listener: () => void,
  ): Promise<import('@capacitor/core').PluginListenerHandle>
  configure(
    options: ReminderConfig & { profile: Profile; goalMetDay: string },
  ): Promise<{ permission: string }>
  requestPermissions(): Promise<{ notifications: string }>
  journal(
    options: import('../core/reminder-journal').JournalRequest,
  ): Promise<import('../core/reminder-journal').JournalView>
  control(options: import('../core/reminder-control').ControlCommand): Promise<{ revision: number }>
  openSettings(options: { target: 'app' | 'channel' }): Promise<void>
  testFeedback(options: {
    scope: string
    generation: number
    revision: number
    testId: string
    value: 'SEEN' | 'UNSEEN'
  }): Promise<void>
  testNotification(options: {
    id: string
    revision: number
    scope: string
    generation: number
  }): Promise<{ receipt: 'submitted' | 'permission' | 'blocked' | 'cooldown' | 'unknown' }>
  status(): Promise<NativeReminderStatus>
}
export interface NativeReminderStatus {
  diagnostics?: {
    checkedAt: number
    runtime: 'not-required' | 'granted' | 'denied' | 'ungranted'
    appSwitch: 'enabled' | 'blocked' | 'unknown'
    channel: 'enabled' | 'blocked' | 'missing' | 'not-required' | 'unknown'
    ordinary: 'visible' | 'absent' | 'unknown'
    test: 'visible' | 'absent' | 'unknown'
  }
  control?: { revision: number; zone: string; kind: string; event: string }
  fresh?: boolean
  scope?: string
  fence?: number
  dirty?: boolean
  generation?: number
  reason?: import('../core/reminder-rhythm').Reason
  history?: import('../core/reminder-rhythm').RhythmHistory
  permission: string
  runtimeGranted: boolean
  pendingAlarm: boolean
  enabled: boolean
  nextAt: number
  config?: ReminderConfig
  profile?: string
  goalMetDay?: string
}
export const nativeAndroid = Capacitor.getPlatform() === 'android'
export const reminderPlugin = registerPlugin<ReminderPlugin & RhythmBridge>('WaterReminders')
export async function configureReminders(config: ReminderConfig, profile: Profile, goalMetDay: string) {
  if (!nativeAndroid) return { permission: 'unsupported' }
  return reminderPlugin.configure({ ...config, profile, goalMetDay })
}
export async function requestNotifications() {
  if (!nativeAndroid) throw new Error('后台提醒仅在 Android 安装版中提供')
  const result = await reminderPlugin.requestPermissions()
  if (result.notifications !== 'granted') throw new Error('通知权限未开启，可到系统设置中允许通知')
}
export async function reminderStatus(): Promise<NativeReminderStatus> {
  return nativeAndroid
    ? reminderPlugin.status()
    : { permission: 'unsupported', runtimeGranted: false, pendingAlarm: false, enabled: false, nextAt: 0 }
}
