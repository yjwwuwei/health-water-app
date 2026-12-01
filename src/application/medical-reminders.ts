import { type ReminderConfig } from '../core/types'
import { configureReminders, reminderStatus } from '../platform/reminders'
import { lockReminders } from '../features/reminders/reminder-settings'
import { errorMessage } from '../core/error'

// The user explicitly agrees to stop ordinary reminders now. The durable off preference
// survives a process stop between IDB and AlarmManager. Re-enabling needs a new user action.
export async function withMedicalSilence<T>(
  reserve: (native: ReminderConfig) => Promise<boolean>,
  commit: () => Promise<T>,
  driver = { read: reminderStatus, configure: configureReminders, lock: lockReminders },
) {
  return driver.lock(async () => {
    const before = await driver.read()
    if (!before.config) throw new Error('无法读取原生提醒配置，计划尚未确认')
    if (!(await reserve(before.config))) return commit()
    try {
      await driver.configure({ ...before.config, enabled: false }, 'guest', '')
      const after = await driver.read()
      if (after.enabled || after.config?.enabled !== false || after.nextAt !== 0 || after.pendingAlarm)
        throw new Error('系统仍有普通提醒计划')
    } catch (e) {
      throw new Error('计划尚未确认，本机已请求暂停提醒，系统取消未核实。请重试。' + errorMessage(e), {
        cause: e,
      })
    }
    try {
      return await commit()
    } catch (e) {
      throw new Error('普通提醒已暂停，计划提交未确认，请重新预览。' + errorMessage(e), { cause: e })
    }
  })
}
