import { describe, expect, it, vi } from 'vitest'
import { diagnosticFile, journalWeek, recentRows, type JournalRow } from '../../src/core/reminder-journal'
import { Repository } from '../../src/data/repository'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { dailyRhythm } from '../../src/core/reminder-rhythm'

const row = (at: number): JournalRow => ({ at, event: 'config', reason: 'SAVED', generation: 2, sent: false })
describe('local explanation copies', () => {
  it('bounds count and age, drops foreign codes and exports only fixed, coarse fields', () => {
    const now = Date.now()
    const rows = Array.from({ length: 230 }, (_, i) => row(now - 300 + i))
    expect(recentRows(rows, now)).toHaveLength(200)
    expect(recentRows([row(now - journalWeek), row(now - journalWeek + 1), row(now + 1)], now)).toHaveLength(
      1,
    )
    const poisoned = { ...row(now), scope: 'private-profile', ml: 300, notes: 'private' }
    const invalid = { ...poisoned, reason: 'private' } as unknown as JournalRow
    const text = diagnosticFile(
      [
        poisoned,
        invalid,
        null as unknown as JournalRow,
        { ...poisoned, event: ['config'] } as unknown as JournalRow,
      ],
      now,
    )
    expect(JSON.parse(text)).toEqual({
      format: 'water-reminder-diagnostics',
      version: 1,
      events: [{ age: 'within-hour', event: 'config', reason: 'SAVED', generation: 2, submitted: false }],
    })
    expect(diagnosticFile(rows, now).length).toBeLessThan(65536)
  })
  it('checks binding and command revision in storage, replays clear without deleting later entries', async () => {
    const db = new Repository('journal-' + crypto.randomUUID(), true)
    try {
      await db.initialize()
      await db.bindProfile('guest')
      const view = await db.reminderView('guest')
      await db.saveRhythm(view, DEFAULT_REMINDER, dailyRhythm('09:00', '21:00'), 60, 'workday')
      const base = { scope: view.facts.scope, generation: 1, op: 'read' as const }
      expect((await db.webJournal('guest', base)).rows).toHaveLength(1)
      const clear = { ...base, op: 'clear' as const, id: 'clear', revision: 0 }
      expect((await db.webJournal('guest', clear)).rows).toHaveLength(0)
      await db.webJournal('guest', base, row(Date.now()))
      expect((await db.webJournal('guest', clear)).rows).toHaveLength(1)
      await expect(db.webJournal('guest', { ...clear, op: 'disable' })).rejects.toThrow('内容不同')
      await expect(db.webJournal('guest', { ...clear, id: 'other' })).rejects.toThrow('已变化')
      await expect(db.webJournal('guest', { ...base, scope: 'other-profile' })).rejects.toThrow('资料已切换')
      await db.webJournal('guest', { ...clear, id: 'off', op: 'disable', revision: 1 })
      expect((await db.webJournal('guest', base, row(Date.now()))).rows).toHaveLength(1)
      vi.spyOn(db, 'webJournal').mockRejectedValueOnce(new Error('synthetic quota'))
      const current = await db.reminderView('guest')
      await db.saveRhythm(current, current.saved!, dailyRhythm('10:00', '17:00'), 60, 'still-saves')
      expect((await db.reminderView('guest')).saved?.revision).toBe(2)
      expect((await db.webJournal('guest', base)).degraded).toBe(true)
    } finally {
      await db.close()
    }
  })
})
