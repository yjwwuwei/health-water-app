import { expect, it } from 'vitest'
import { Repository } from '../../src/data/repository'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { dailyRhythm } from '../../src/core/reminder-rhythm'
import { localDate } from '../../src/core/dates'

it('saves one local revision, preserves original preferences and rejects stale, conflicting or old writers', async () => {
  const db = new Repository('rhythm-' + crypto.randomUUID(), true)
  try {
    await db.initialize()
    await db.bindProfile('guest')
    const view = await db.reminderView('guest'),
      rhythm = dailyRhythm('22:00', '06:00')
    await db.saveRhythm(view, DEFAULT_REMINDER, rhythm, 60, 'save-1')
    const saved = await db.setting('reminders', DEFAULT_REMINDER)
    expect(saved).toMatchObject({ enabled: false, revision: 1, rhythm })
    expect(await db.setting('rhythm:original', null)).toEqual(DEFAULT_REMINDER)
    await db.saveRhythm(view, DEFAULT_REMINDER, rhythm, 60, 'save-1')
    await expect(db.saveRhythm(view, DEFAULT_REMINDER, rhythm, 90, 'save-1')).rejects.toThrow('重复')
    await expect(db.saveRhythm(view, DEFAULT_REMINDER, rhythm, 60, 'save-2')).rejects.toThrow('变化')
    await expect(db.saveReminderSettings(view.binding, saved, DEFAULT_REMINDER)).rejects.toThrow('新版')
    expect(await db.setting('reminders', null)).toEqual(saved)
    expect((await db.reminderView('guest')).facts.days[localDate()]).toBe('open')
  } finally {
    await db.close()
  }
})
