import { afterEach, expect, it, vi } from 'vitest'
import { Repository } from '../../src/data/repository'
import { openWaterDB } from '../../src/data/database'
import { shiftDate } from '../../src/core/dates'
import { onboardingBirthKey, onboardingKey, type HabitChoice } from '../../src/core/onboarding'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { createDrinkCommand } from '../../src/application/record-drink'
import { LedgerIdentityError } from '../../src/core/error'
import { changeReminder, syncReminder } from '../../src/features/reminders/reminder-settings'
import type { NativeReminderStatus } from '../../src/platform/reminders'

const empty = { records: [], settings: [], localStorage: null }
const connections: Repository[] = []
const unique = () => 'habits-' + crypto.randomUUID()
function connect(name = unique(), local = true) {
  const repo = new Repository(name, local)
  connections.push(repo)
  return repo
}
async function boot(r: Repository) {
  await r.initialize(empty)
  return r.bindProfile('guest')
}
async function view(r: Repository) {
  return r.onboarding(await r.currentBinding('guest'))
}
async function step(r: Repository, action: HabitChoice) {
  await r.saveOnboarding(await view(r), crypto.randomUUID(), action)
}
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await Promise.all(connections.splice(0).map((r) => r.close()))
})
it('serializes simultaneous first migrations, skips only installation metadata and reopens without an invitation', async () => {
  const name = unique(),
    a = connect(name),
    b = connect(name)
  await Promise.all([boot(a), boot(b)])
  const first = await view(a)
  expect(first.invite).toBe(true)
  expect(await view(b)).toEqual(first)
  await step(a, { kind: 'skip', step: 'cup' })
  await step(b, { kind: 'skip', step: 'goal' })
  await step(a, { kind: 'skip', step: 'reminder' })
  const c = connect(name)
  await boot(c)
  expect((await view(c)).invite).toBe(false)
  expect(await a.all('guest')).toEqual([])
  expect(await a.setting('cups:guest', null)).toBeNull()
  expect(await a.setting('reminders', null)).toBeNull()
  expect(JSON.stringify(await a.exportFile('guest'))).not.toContain('onboarding')
})
it.each(['old-empty', 'v3', 'goal', 'settings', 'tombstone', 'backup-only', 'existing-empty-legacy'])(
  'protects %s even without an onboarding flag',
  async (kind) => {
    const name = unique()
    const db = await openWaterDB(name)
    if (kind === 'v3') {
      const old = connect(name, false)
      await old.initialize(empty)
    }
    if (kind === 'old-empty')
      await db.put('meta', { key: 'migration-v3', value: { completedAt: 10, count: 0 } })
    if (kind === 'goal' || kind === 'tombstone')
      await db.put('entities', {
        profile: 'guest',
        id: 'goal-2025-01-01',
        kind: 'goal',
        version: 3,
        updatedAt: 1,
        date: '2025-01-01',
        amountMl: 1700,
        deleted: kind === 'tombstone',
      })
    if (kind === 'settings')
      await db.put('meta', {
        key: 'reminders',
        value: { ...DEFAULT_REMINDER, start: '10:00', enabled: true },
      })
    if (kind === 'backup-only')
      await db.put('backups', { id: 'import-old', createdAt: 1, payload: { synthetic: true } })
    const before = await db.getAll('entities'),
      r = connect(kind === 'existing-empty-legacy' ? unique() : name)
    await r.initialize({
      ...empty,
      ...(kind === 'existing-empty-legacy' ? { existingEmptyDatabase: true as const } : {}),
    })
    await r.bindProfile('guest')
    expect((await view(r)).invite).toBe(false)
    expect(await r.all('guest')).toEqual(before)
    if (kind === 'settings')
      expect((await view(r)).reminders).toMatchObject({ start: '10:00', enabled: true })
    if (kind === 'backup-only') expect(await db.get('backups', 'import-old')).toBeDefined()
    db.close()
  },
)
it('keeps identity damage on the recovery path', async () => {
  const name = unique(),
    r = connect(name)
  await boot(r)
  await (await r.db).delete('meta', 'vnext:identity')
  await expect(connect(name).initialize(empty)).rejects.toBeInstanceOf(LedgerIdentityError)
})
it('guards custom cup retries across two connections, ordered selection and historic snapshots', async () => {
  const name = unique(),
    a = connect(name),
    b = connect(name)
  const owner = await boot(a)
  await boot(b)
  const draft = await view(a),
    cup = draft.cups[1]
  const recorded = await a.record(createDrinkCommand(owner, cup.capacityMl, { cup }))
  const id = crypto.randomUUID(),
    choice = { kind: 'custom' as const, label: '实验杯', capacityMl: 311 }
  await Promise.all([a.saveOnboarding(draft, id, choice), b.saveOnboarding(draft, id, choice)])
  expect((await a.cups('guest')).filter((c) => c.id === id)).toHaveLength(1)
  expect((await b.cups('guest'))[0]).toMatchObject({ id, capacityMl: 311, favorite: true })
  await expect(b.saveOnboarding(draft, crypto.randomUUID(), choice)).rejects.toThrow('另一窗口')
  const backup = await a.exportFile('guest')
  expect(backup.version === 4 && backup.details.find((d) => d.entityId === recorded)?.cup?.label).toBe(
    cup.label,
  )
  expect((await view(connect(name))).step).toBe('goal')
})
it.each(['renamed', 'archived'])('rejects a cup draft after the chosen template was %s', async (kind) => {
  const name = unique(),
    a = connect(name),
    b = connect(name)
  await boot(a)
  await boot(b)
  const draft = await view(a)
  const before = draft.cups[0],
    changed = { ...before, ...(kind === 'renamed' ? { label: '新的杯名' } : { archivedAt: 123 }) }
  await b.saveCup('guest', changed)
  await expect(a.saveOnboarding(draft, 'old-cup', { kind: 'cup', cupId: before.id })).rejects.toThrow('修改')
  expect((await a.cups('guest')).find((c) => c.id === before.id)).toEqual(changed)
  expect((await view(a)).revision).toBe(0)
})
it('rolls back a selected cup when its progress write fails, and permits the same command to retry', async () => {
  const r = connect()
  await boot(r)
  const draft = await view(r),
    choice = { kind: 'custom' as const, label: '重试杯', capacityMl: 188 }
  const original = IDBObjectStore.prototype.put
  const fault = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (value.key === onboardingKey) throw new DOMException('合成配额不足', 'QuotaExceededError')
    return original.call(this, value, key)
  })
  await expect(r.saveOnboarding(draft, 'retry', choice)).rejects.toThrow('配额')
  expect(await r.cups('guest')).toEqual(draft.cups)
  expect((await view(r)).step).toBe('cup')
  fault.mockRestore()
  await r.saveOnboarding(draft, 'retry', choice)
  expect((await r.cups('guest')).filter((c) => c.id === 'retry')).toHaveLength(1)
})
it.each(['midnight', 'future-plan', 'tombstone'])('rejects stale initial goal on %s', async (kind) => {
  const name = unique(),
    a = connect(name),
    b = connect(name)
  await boot(a)
  await boot(b)
  await step(a, { kind: 'skip', step: 'cup' })
  const draft = await view(a)
  if (kind === 'midnight') {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(shiftDate(draft.date, 1) + 'T10:00:00'))
  }
  if (kind === 'future-plan') await b.setGoal('guest', 1745)
  if (kind === 'tombstone')
    await (
      await b.db
    ).put('entities', {
      id: 'goal-' + draft.date,
      profile: 'guest',
      date: draft.date,
      version: 2,
      updatedAt: 1,
      deleted: true,
      amountMl: 1450,
      kind: 'goal',
    })
  const before = await b.all('guest')
  await expect(
    a.saveOnboarding(draft, 'goal', { kind: 'goal', date: draft.date, amountMl: 1100 }),
  ).rejects.toThrow(/日期|已有/)
  expect(await b.all('guest')).toEqual(before)
})
it('creates one explicitly dated goal without changing earlier history and leaves it intact on voluntary skip', async () => {
  const r = connect()
  await boot(r)
  await step(r, { kind: 'skip', step: 'cup' })
  const d = await view(r)
  const choice = { kind: 'goal' as const, date: d.date, amountMl: 1234 }
  await r.saveOnboarding(d, 'first-goal', choice)
  await r.saveOnboarding(d, 'first-goal', choice)
  expect(await r.goal('guest', shiftDate(d.date, -1))).toBeNull()
  expect(await r.goal('guest', d.date)).toBe(1234)
  await step(r, { kind: 'finish' })
  await step(r, { kind: 'skip', step: 'cup' })
  await step(r, { kind: 'skip', step: 'goal' })
  expect(await r.all('guest')).toHaveLength(1)
})
it('refuses a stale draft after a real import, binding generation change, or another window finishing', async () => {
  const name = unique(),
    a = connect(name),
    b = connect(name)
  const owner = await boot(a)
  await boot(b)
  let d = await view(a)
  await step(b, { kind: 'finish' })
  await expect(
    a.saveOnboarding(d, 'late', { kind: 'custom', label: '迟到', capacityMl: 123 }),
  ).rejects.toThrow()
  d = await view(a)
  const file = JSON.stringify(await b.exportFile('guest'))
  await b.commitBackup(await b.prepareBackup(owner, file, 'keep'), file)
  await expect(a.saveOnboarding(d, 'late-import', { kind: 'cup', cupId: d.cups[1].id })).rejects.toThrow(
    '导入',
  )
  d = await view(a)
  expect(d.invite).toBe(false)
  await b.setSetting('binding:vnext-local', { ...owner, profileGeneration: owner.profileGeneration + 1 })
  await expect(a.saveOnboarding(d, 'late-owner', { kind: 'finish' })).rejects.toThrow('资料')
  expect(await a.setting('cups:guest', null)).toBeNull()
})
it('keeps a writable ledger when optional fresh-install evidence cannot be saved or read', async () => {
  const put = IDBObjectStore.prototype.put
  const fault = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    v,
    k,
  ) {
    if (v.key === onboardingBirthKey) throw new DOMException('optional marker failure', 'QuotaExceededError')
    return put.call(this, v, k)
  })
  const r = connect()
  await boot(r)
  fault.mockRestore()
  expect((await view(r)).invite).toBe(false)
  await r.add('guest', 85)
  expect(await r.all('guest')).toHaveLength(1)
  const read = vi.spyOn(IDBObjectStore.prototype, 'getAllKeys').mockImplementationOnce(() => {
    throw new Error('optional probe unavailable')
  })
  const second = connect()
  await boot(second)
  read.mockRestore()
  expect((await view(second)).invite).toBe(false)
  await second.add('guest', 60)
  expect(await second.all('guest')).toHaveLength(1)
})
it('accepts a reminder baseline only once and refuses old settings or binding generations', async () => {
  const name = unique(),
    a = connect(name),
    b = connect(name),
    owner = await boot(a)
  await boot(b)
  const old = { ...DEFAULT_REMINDER, start: '11:00' }
  await a.saveReminderSettings(owner, null, old)
  await expect(b.saveReminderSettings(owner, null, DEFAULT_REMINDER)).rejects.toThrow('已变化')
  const updated = { ...old, intervalMinutes: 30 }
  await b.saveReminderSettings(owner, old, updated)
  await expect(a.saveReminderSettings(owner, old, { ...old, enabled: true })).rejects.toThrow('已变化')
  await b.setSetting('binding:vnext-local', { ...owner, profileGeneration: owner.profileGeneration + 1 })
  await expect(a.saveReminderSettings(owner, updated, old)).rejects.toThrow('资料已切换')
  expect(await a.setting('reminders', null)).toEqual(updated)
})
function device(grant = false) {
  let state: NativeReminderStatus = {
    runtimeGranted: grant,
    pendingAlarm: false,
    permission: grant ? 'granted' : 'denied',
    enabled: false,
    nextAt: 0,
    config: DEFAULT_REMINDER,
    profile: 'guest',
    goalMetDay: '',
  }
  const driver = {
    read: vi.fn(async () => ({ ...state })),
    request: vi.fn(async () => {
      state = { ...state, runtimeGranted: true, permission: 'granted' }
    }),
    configure: vi.fn(async (config: typeof DEFAULT_REMINDER) => {
      state = {
        ...state,
        config,
        enabled: config.enabled,
        pendingAlarm: config.enabled,
        nextAt: config.enabled ? 12345 : 0,
      }
      return { permission: state.permission }
    }),
  }
  const input = {
    expected: DEFAULT_REMINDER,
    next: { ...DEFAULT_REMINDER, enabled: true },
    profile: 'guest' as const,
    day: '',
    verify: vi.fn(async () => {}),
    persist: vi.fn(async () => {}),
    rememberPrevious: vi.fn(async () => {}),
    authoritative: vi.fn(async () => ({ config: DEFAULT_REMINDER, profile: 'guest' as const, day: '' })),
  }
  return {
    driver,
    input,
    channelOff: () => {
      state = { ...state, permission: 'denied' }
    },
    state: () => state,
  }
}
it('only explicitly enabling calls permission; read, refusal, channel block and previously granted states are distinct', async () => {
  const { driver, input } = device()
  await syncReminder(DEFAULT_REMINDER, 'guest', '', driver)
  expect(driver.request).not.toHaveBeenCalled()
  expect(driver.configure).not.toHaveBeenCalled()
  driver.request.mockRejectedValueOnce(new Error('拒绝或取消'))
  await expect(changeReminder(input, driver)).rejects.toThrow('拒绝')
  expect(input.persist).not.toHaveBeenCalled()
  await changeReminder(input, driver)
  expect(driver.request).toHaveBeenCalledTimes(2)
  expect(input.persist).toHaveBeenCalledOnce()
  const other = device(true)
  other.channelOff()
  await expect(changeReminder(other.input, other.driver)).rejects.toThrow('渠道')
  expect(other.driver.request).not.toHaveBeenCalled()
  expect(other.input.persist).not.toHaveBeenCalled()
  const allowed = device(true)
  await changeReminder(allowed.input, allowed.driver)
  expect(allowed.driver.request).not.toHaveBeenCalled()
  await syncReminder(allowed.input.next, 'guest', '', allowed.driver)
  expect(allowed.driver.configure).toHaveBeenCalledOnce()
})
it('revalidates a delayed permission result after page exit before configuring or persisting', async () => {
  const { driver, input } = device()
  let resume!: () => void, entered!: () => void
  const waiting = new Promise<void>((r) => {
    entered = r
  })
  const grant = driver.request.getMockImplementation()!
  driver.request.mockImplementationOnce(async () => {
    entered()
    await new Promise<void>((r) => {
      resume = r
    })
    await grant()
  })
  const result = changeReminder(input, driver)
  await waiting
  input.verify.mockRejectedValue(new Error('已退出'))
  resume()
  await expect(result).rejects.toThrow('已退出')
  expect(driver.configure).not.toHaveBeenCalled()
  expect(input.persist).not.toHaveBeenCalled()
})
it('preserves a native-only legacy reminder when opening a page and can reconcile an interrupted explicit change', async () => {
  const { driver, input, state } = device(true),
    old = { ...DEFAULT_REMINDER, enabled: true, start: '10:00', intervalMinutes: 120 }
  await driver.configure(old)
  driver.configure.mockClear()
  expect((await syncReminder(null, 'guest', '', driver)).config).toEqual(old)
  expect(driver.configure).not.toHaveBeenCalled()
  expect(driver.request).not.toHaveBeenCalled()
  await syncReminder(DEFAULT_REMINDER, 'guest', '', driver)
  expect(state().enabled).toBe(false)
  input.rememberPrevious.mockRejectedValueOnce(new Error('无法保留原设置'))
  driver.configure.mockClear()
  await expect(changeReminder(input, driver)).rejects.toThrow('无法保留')
  expect(driver.configure).not.toHaveBeenCalled()
  expect(input.persist).not.toHaveBeenCalled()
})
it('compensates native on store/plugin failure from the latest preferences and reports incomplete compensation', async () => {
  const { driver, input, state } = device(true)
  input.persist.mockRejectedValueOnce(new Error('配额不足'))
  await expect(changeReminder(input, driver)).rejects.toThrow('配额')
  expect(state().enabled).toBe(false)
  driver.configure.mockRejectedValueOnce(new Error('插件异常'))
  await expect(changeReminder(input, driver)).rejects.toThrow('插件异常')
  driver.configure.mockRejectedValue(new Error('离线插件异常'))
  await expect(changeReminder(input, driver)).rejects.toThrow('系统计划也未能核对')
})
