import { expect, it, vi } from 'vitest'
import { reconcileExecution } from '../../src/application/reminder-execution'
import { changeReminder } from '../../src/features/reminders/reminder-settings'
import { Repository } from '../../src/data/repository'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { dailyRhythm } from '../../src/core/reminder-rhythm'
import type { NativeReminderStatus } from '../../src/platform/reminders'
import type { RhythmBridge } from '../../src/platform/rhythm'
const lock = <T>(work: () => Promise<T>) => work()

it('quiesces a failed readback, then repairs the same committed preference from a reopened ledger', async () => {
  const name = 'execution-' + crypto.randomUUID()
  let db = new Repository(name, true)
  let state: NativeReminderStatus = {
    enabled: false,
    runtimeGranted: true,
    permission: 'granted',
    config: DEFAULT_REMINDER,
    scope: '',
    fence: 2,
    nextAt: 0,
    pendingAlarm: false,
  }
  const bridge: RhythmBridge = {
    status: vi.fn(async () => ({ ...state })),
    invalidate: vi.fn(async () => {
      state = { ...state, dirty: true, fence: state.fence! + 1, nextAt: 0, pendingAlarm: false }
    }),
    applyRhythm: vi.fn(async ({ config, facts, fence }) => {
      expect(fence).toBe(state.fence)
      state = {
        ...state,
        config,
        enabled: config.enabled,
        dirty: false,
        scope: facts.scope,
        pendingAlarm: false,
        nextAt: 0,
        reason: 'DISABLED',
      }
      return state
    }),
  }
  try {
    await db.initialize()
    await db.bindProfile('guest')
    await db.saveRhythm(
      await db.reminderView('guest'),
      DEFAULT_REMINDER,
      dailyRhythm('22:00', '06:00'),
      60,
      'night',
    )
    vi.mocked(bridge.applyRhythm).mockRejectedValueOnce(new Error('synthetic native persistence failure'))
    await expect(reconcileExecution(db, 'guest', bridge, lock)).rejects.toThrow('synthetic')
    expect(state.dirty).toBe(true)
    await db.close()
    db = new Repository(name, true)
    await db.initialize()
    const repaired = await reconcileExecution(db, 'guest', bridge, lock)
    expect(repaired).toMatchObject({
      dirty: false,
      pendingAlarm: false,
      enabled: false,
      config: { revision: 1, intervalMinutes: 60 },
    })
    vi.mocked(bridge.status)
      .mockResolvedValueOnce(state)
      .mockResolvedValueOnce({ ...state, pendingAlarm: true })
    await expect(reconcileExecution(db, 'guest', bridge, lock)).rejects.toThrow('未确认')
    expect(state.dirty).toBe(true)
  } finally {
    await db.close()
  }
})

it('an IDB failure reconciles durable state and an unconfirmed post-commit apply is reported separately', async () => {
  const status: NativeReminderStatus = {
    enabled: false,
    runtimeGranted: true,
    permission: 'granted',
    config: DEFAULT_REMINDER,
    pendingAlarm: false,
    nextAt: 0,
  }
  const driver = { read: async () => status, request: vi.fn(), configure: vi.fn() }
  const reconcile = vi.fn(async () => status),
    persist = vi.fn(async () => {})
  const input = {
    expected: DEFAULT_REMINDER,
    next: DEFAULT_REMINDER,
    profile: 'guest' as const,
    day: '',
    verify: async () => {},
    rememberPrevious: async () => {},
    authoritative: async () => ({ config: DEFAULT_REMINDER, profile: 'guest' as const, day: '' }),
    reconcileCommitted: reconcile,
    persist,
  }
  persist.mockRejectedValueOnce(new Error('IDB quota'))
  await expect(changeReminder(input, driver)).rejects.toThrow('IDB quota')
  expect(reconcile).toHaveBeenCalledOnce()
  persist.mockRejectedValueOnce(new Error('IDB quota'))
  reconcile.mockRejectedValueOnce(new Error('offline'))
  await expect(changeReminder(input, driver)).rejects.toThrow('补偿均未确认')
  reconcile.mockRejectedValueOnce(new Error('native readback'))
  await expect(changeReminder(input, driver)).rejects.toThrow('本机偏好已保存')
  expect(driver.request).not.toHaveBeenCalled()
})

it('a late coordinator from the old window cannot invalidate the newly bound profile', async () => {
  const db = new Repository('control-owner-' + crypto.randomUUID(), false)
  const bridge: RhythmBridge = {
    status: vi.fn(async () => ({
      enabled: true,
      permission: 'granted',
      runtimeGranted: true,
      nextAt: 100,
      pendingAlarm: true,
      profile: 'user:synthetic',
      config: { ...DEFAULT_REMINDER, enabled: true },
    })),
    invalidate: vi.fn(async () => {}),
    applyRhythm: vi.fn(),
  }
  try {
    await db.initialize()
    await db.bindProfile('guest')
    await db.bindProfile('user:synthetic')
    await expect(reconcileExecution(db, 'guest', bridge, lock)).rejects.toThrow('资料已切换')
    expect(bridge.invalidate).not.toHaveBeenCalled()
    expect(bridge.applyRhythm).not.toHaveBeenCalled()
  } finally {
    await db.close()
  }
})
