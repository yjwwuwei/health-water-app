import { capabilities } from '../../app/capabilities'
import { useEffect, useState } from 'react'
import type { Profile, ReminderConfig } from '../../core/types'
import { ledger as repo } from '../../app/services'
import { configureReminders, reminderStatus, requestNotifications } from '../../platform/reminders'
import { errorMessage } from '../../core/error'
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
  useEffect(() => {
    if (!ready || !capabilities().reminders) return
    let active = true
    void configureReminders(reminders, profile, goal !== null && total >= goal ? today : '')
      .then(() => reminderStatus())
      .then((s) => {
        if (active)
          setReminderMessage(
            s.permission !== 'granted' && reminders.enabled
              ? '系统通知未开启，请到系统设置允许通知'
              : s.enabled && s.nextAt
                ? `下次预计：${new Date(s.nextAt).toLocaleString('zh-CN')}`
                : '提醒已关闭',
          )
      })
      .catch((e) => {
        if (active) setReminderMessage(errorMessage(e))
      })
    return () => {
      active = false
    }
  }, [ready, reminders, profile, total, goal, today, resumeRevision])
  async function updateReminders(next: ReminderConfig) {
    if (!capabilities().reminders) throw new Error('此设备没有可用的原生提醒')
    if (next.start >= next.end) throw new Error('清醒时段的结束时间需要晚于开始时间')
    if (next.enabled && !reminders.enabled) await requestNotifications()
    await configureReminders(next, profile, goal !== null && total >= goal ? today : '')
    await repo.setSetting('reminders', next)
  }
  return { reminderMessage, updateReminders }
}
