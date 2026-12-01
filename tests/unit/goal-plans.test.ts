import { changeReminder } from '../../src/features/reminders/reminder-settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Repository } from '../../src/data/repository'
import { stores } from '../../src/data/database'
import { createDrinkCommand } from '../../src/application/record-drink'
import { withMedicalSilence } from '../../src/application/medical-reminders'
import { canonical, sha256 } from '../../src/core/backup'
import { localDate, shiftDate } from '../../src/core/dates'
import { dailyRhythm, decideRhythm, emptyHistory } from '../../src/core/reminder-rhythm'
import {
  evaluate,
  emptyAmounts,
  planLabel,
  type PlanAction,
  type PlanInput,
  type PlanScope,
} from '../../src/core/plans'
import { DEFAULT_REMINDER, type GoalPolicy } from '../../src/core/types'
import { offsetMinutes, snapshotBeverage, type ProfileBinding } from '../../src/core/drink-contract'
import type { NativeReminderStatus } from '../../src/platform/reminders'
import { planKey } from '../../src/data/goal-plans'
import v3 from '../fixtures/core07/v3-empty.json'
import v4 from '../fixtures/core07/v4-empty.json'
import v5 from '../fixtures/core07/v5-plans.json'

const feb = '2024-02-28',
  leap = '2024-02-29',
  march = '2024-03-01'
const setDay = (s: string) => vi.setSystemTime(new Date(s + 'T10:00:00Z'))
const ordinary = (date: string, scope: PlanScope = 'water', amountMl = 400): PlanInput => ({
  date,
  mode: 'target',
  scope,
  amountMl,
  meaning: null,
})
const paused = (date: string): PlanInput => ({
  date,
  mode: 'paused',
  scope: null,
  amountMl: null,
  meaning: null,
})
let a: Repository, b: Repository, owner: ProfileBinding
const opened: Repository[] = []
async function fresh(name: string = crypto.randomUUID(), local = true) {
  const repo = new Repository(name, local)
  opened.push(repo)
  await repo.initialize({ records: [], settings: [], localStorage: null })
  return repo
}
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setDay(feb)
  const name = crypto.randomUUID()
  a = await fresh(name)
  b = await fresh(name)
  owner = await a.bindProfile('guest')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  await Promise.all(opened.splice(0).map((r) => r.close()))
})
const preview = (action: PlanAction, id = crypto.randomUUID() as string, repo = a) =>
  repo.previewPlan({ binding: owner, action, id })
async function create(input: PlanInput) {
  const p = await preview({ kind: 'create', input })
  await a.commitPlan(p)
  return p.revision
}
async function state(repo = a) {
  const tx = (await repo.db).transaction(stores)
  return Promise.all(stores.map((s) => tx.objectStore(s).getAll()))
}
const evaluateDay = (date: string, repo = a) => repo.evaluateDay('guest', date)
async function sample() {
  const water = await a.record(createDrinkCommand(owner, 250, { beverage: 'water' }))
  const tea = await a.record(createDrinkCommand(owner, 200, { beverage: 'tea' }))
  return { water, tea }
}
function old(date: string, deleted = false): GoalPolicy {
  return {
    kind: 'goal',
    profile: 'guest',
    id: 'goal-' + date,
    date,
    version: 3,
    updatedAt: 100,
    deleted,
    amountMl: 500,
  }
}
async function sign(data: Record<string, unknown>) {
  const content = { ...data }
  delete content.sha256
  return JSON.stringify({ ...content, sha256: await sha256(canonical(content)) })
}

it('previews today with existing drinks, switches scopes, pauses unambiguously and resumes under another identity', async () => {
  await sample()
  const initial = await state()
  expect(await evaluateDay(feb)).toMatchObject({ mode: 'record', goalMl: null, totalRecordedMl: 450 })
  const first = await preview({ kind: 'create', input: ordinary(feb) })
  expect(first.after).toMatchObject({ eligibleMl: 250, waterMl: 250, totalRecordedMl: 450, reached: false })
  expect(await state()).toEqual(initial)
  await a.commitPlan(first)
  const next = await create(ordinary(leap, 'known'))
  const moved = await preview({
    kind: 'edit',
    id: next.id,
    revision: 1,
    input: ordinary(march, 'known', 350),
  })
  expect(moved.impacts.map((d) => [d.date, d.before.scope, d.after.scope])).toEqual([
    [leap, 'known', 'water'],
    [march, 'known', 'known'],
  ])
  await b.commitPlan(moved)
  const cancel = await preview({ kind: 'cancel', id: next.id, revision: 2 })
  expect(cancel.after.policyId).toBe(first.revision.id)
  await a.commitPlan(cancel)
  const pause = await create(paused(leap)),
    resume = await create(ordinary(march, 'known'))
  expect(pause.id).not.toBe(next.id)
  expect(resume.id).not.toBe(pause.id)
  setDay(leap)
  await sample()
  expect(await evaluateDay(leap)).toMatchObject({
    policyId: pause.id,
    goalMl: null,
    mode: 'paused',
    reached: false,
  })
  setDay(march)
  await sample()
  expect(await evaluateDay(march, b)).toMatchObject({
    policyId: resume.id,
    eligibleMl: 450,
    totalRecordedMl: 450,
    reached: true,
  })
  expect(await evaluateDay(feb)).toEqual(first.after)
  await expect(preview({ kind: 'cancel', id: pause.id, revision: 1 })).rejects.toThrow('未生效')
  expect(
    (await b.plans('guest')).journal.filter((r) => r.id === next.id).map((r) => [r.revision, r.deleted]),
  ).toEqual([
    [1, false],
    [2, false],
    [3, true],
  ])
})
it('changes the next reminder after committed cups and undo under water-only and known-drink plans', async () => {
  await create(ordinary(feb, 'water'))
  await create(ordinary(leap, 'known'))
  async function decision() {
    const now = Date.now()
    const { facts } = await b.reminderView('guest', now, 'UTC')
    return decideRhythm({
      now,
      zone: 'UTC',
      generation: 1,
      enabled: true,
      permission: true,
      channel: true,
      rhythm: dailyRhythm('09:00', '18:00'),
      interval: 60,
      facts,
      history: emptyHistory,
    })
  }
  const nextHour = () => Date.now() + 3600000
  await sample()
  expect(await decision()).toMatchObject({ reason: 'COOLDOWN', nextAt: nextHour() })
  setDay(leap)
  const { tea, water } = await sample()
  expect(await decision()).toMatchObject({ reason: 'GOAL', nextAt: Date.parse(march + 'T09:00:00Z') })
  await a.remove('guest', tea)
  expect(await decision()).toMatchObject({ reason: 'COOLDOWN', nextAt: nextHour() })
  await a.remove('guest', water)
  expect(await decision()).toMatchObject({ reason: 'WAIT', nextAt: nextHour() })
})
it('preserves old goal IDs, tombstones, UTC and unknown amounts in caches, single/bulk previews and decision reads', async () => {
  const db = await a.db
  await db.put('entities', old(feb))
  await db.put('entities', old('2024-03-07', true))
  await expect(preview({ kind: 'create', input: ordinary('2024-03-07') })).rejects.toThrow('墓碑')
  await create(ordinary(leap))
  await create(ordinary(march, 'known'))
  await sample()
  await a.add('guest', 75)
  expect(await evaluateDay(feb)).toMatchObject({
    scope: 'v3-total',
    eligibleMl: 525,
    unknownMl: 75,
    reached: true,
    complete: true,
  })
  setDay(leap)
  const { tea, water } = await sample()
  await db.put('entities', {
    id: 'legacy-test',
    kind: 'legacy',
    date: leap,
    profile: 'guest',
    origin: 'v1-local-utc',
    originalDate: leap,
    deleted: false,
    updatedAt: 2,
    version: 1,
    amountMl: 100,
  })
  await a.add('guest', 75)
  const value = await evaluateDay(leap)
  expect(value).toMatchObject({
    eligibleMl: 250,
    unknownMl: 175,
    totalRecordedMl: 625,
    complete: false,
    reached: false,
  })
  expect((await a.days('guest', leap, leap))[0].evaluation).toEqual(value)
  expect((await db.get('backups', 'pre-goal-plans:guest'))?.payload).toEqual({
    legacy: [old(feb), old('2024-03-07', true)],
  })
  setDay(march)
  const sum = await sample()
  const fixed = { id: crypto.randomUUID(), binding: owner }
  const single = await a.previewHistory({
    ...fixed,
    action: {
      kind: 'edit',
      target: { id: tea, version: 1 },
      amountMl: 200,
      timeZone: 'UTC',
      occurredAt: Date.now(),
    },
  })
  expect(
    single.days.map((d) => [
      d.evaluations.before.eligibleMl,
      d.evaluations.after.eligibleMl,
      d.evaluations.after.unknownMl,
    ]),
  ).toEqual([
    [250, 250, 175],
    [450, 650, 0],
  ])
  const bulk = await a.previewHistory({
    ...fixed,
    action: {
      kind: 'shift',
      targets: [
        { id: tea, version: 1 },
        { id: water, version: 1 },
      ],
      days: 1,
    },
  })
  expect(bulk.days.map((d) => d.evaluations.after.eligibleMl)).toEqual([0, 900])
  expect(sum.water).not.toBe(water)
  await a.commitHistory(bulk)
  expect((await a.days('guest', leap, march)).map((d) => d.evaluation)).toEqual(
    await Promise.all([evaluateDay(leap), evaluateDay(march)]),
  )
  expect(await db.get('entities', ['guest', old(feb).id])).toEqual(old(feb))
})
it('protects a preview through midnight, travel, DST, leap/year boundaries and backwards time', async () => {
  expect(shiftDate(leap, 1)).toBe(march)
  expect(shiftDate('2024-12-31', 1)).toBe('2025-01-01')
  expect(localDate(Date.parse('2024-03-10T04:30:00Z'), 'America/New_York')).toBe('2024-03-09')
  expect(localDate(Date.parse('2024-03-10T07:30:00Z'), 'America/New_York')).toBe('2024-03-10')
  expect(localDate(Date.parse('2024-03-10T04:30:00Z'), 'Asia/Kathmandu')).toBe('2024-03-10')
  const p = await preview({ kind: 'create', input: ordinary(march) })
  setDay(leap)
  await expect(a.commitPlan(p)).rejects.toThrow('重新预览')
  setDay('2024-02-27')
  await expect(a.commitPlan(p)).rejects.toThrow('回拨')
  setDay(feb)
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions
  const swap = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone: p.zone === 'UTC' ? 'Asia/Kathmandu' : 'UTC' }
  })
  await expect(a.commitPlan(p)).rejects.toThrow('重新预览')
  swap.mockRestore()
  expect((await a.plans('guest')).journal).toEqual([])
  await a.commitPlan(p)
  setDay('2024-02-27')
  await expect(preview({ kind: 'create', input: ordinary('2024-04-01') })).rejects.toThrow('回拨')
})
it('serializes two real connections, rejects stale records, binding, imports, stale edits and altered replay payloads', async () => {
  const one = await preview({ kind: 'create', input: ordinary(leap) }),
    two = await preview({ kind: 'create', input: ordinary(leap, 'known') }, 'other', b)
  const results = await Promise.allSettled([a.commitPlan(one), b.commitPlan(two)])
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
  const win = results[0].status === 'fulfilled' ? one : two
  await b.commitPlan(win)
  await expect(
    a.commitPlan({ ...win, command: { ...win.command, action: { kind: 'create', input: paused(leap) } } }),
  ).rejects.toThrow('载荷')
  const act = { kind: 'edit', id: win.revision.id, revision: 1, input: ordinary(march) } as const
  const stale = await preview(act)
  await b.commitPlan(await preview({ ...act, input: paused(march) }))
  await expect(a.commitPlan(stale)).rejects.toThrow('版本')
  const future = await preview({ kind: 'create', input: ordinary('2024-04-02') })
  const raw = JSON.stringify(v3)
  await b.commitBackup(await b.prepareBackup(owner, raw, 'keep'), raw)
  await expect(a.commitPlan(future)).rejects.toThrow('重新预览')
  const p = await preview({ kind: 'create', input: ordinary('2024-04-02') })
  await (await b.db).put('meta', { key: 'binding:vnext-local', value: { ...owner, profileGeneration: 9 } })
  await expect(a.commitPlan(p)).rejects.toThrow('资料')
})
it('rejects first-day confirmation when another window adds a fact, even if policy itself did not change', async () => {
  const p = await preview({ kind: 'create', input: ordinary(feb) })
  await b.record(createDrinkCommand(owner, 150))
  await expect(a.commitPlan(p)).rejects.toThrow('重新预览')
})
it.each(['snapshot', 'journal', 'receipt'])(
  'strict transaction rolls back at %s and the same command can retry',
  async (stage) => {
    const p = await preview({ kind: 'create', input: ordinary(leap) })
    const before = await state()
    const method = stage === 'journal' ? 'put' : 'add'
    const original = IDBObjectStore.prototype[method]
    const failure = vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (
        (value.id === 'pre-goal-plans:guest' && stage === 'snapshot') ||
        (value.key === planKey && stage === 'journal') ||
        (value.key?.startsWith('plan-command:') && stage === 'receipt')
      )
        throw new DOMException('synthetic quota', 'QuotaExceededError')
      return original.call(this, value, key)
    })
    await expect(a.commitPlan(p)).rejects.toThrow('synthetic quota')
    failure.mockRestore()
    expect(await state()).toEqual(before)
    await a.commitPlan(p)
    await b.commitPlan(p)
    expect((await b.plans('guest')).journal).toHaveLength(1)
  },
)
it('keeps each medical meaning separate, silences existing prefs immediately and does not resume them on exit', async () => {
  await a.setSetting('reminders', { ...DEFAULT_REMINDER, enabled: true })
  for (const [date, meaning] of [
    [leap, 'limit'],
    [march, 'reference'],
    ['2024-03-02', null],
  ] as const) {
    await create({ date, mode: 'medical', scope: 'known', amountMl: meaning ? 100 : null, meaning })
    const value = await evaluateDay(date)
    expect(value).toMatchObject({
      mode: 'medical',
      goalMl: null,
      reached: false,
      meaning,
      referenceMl: meaning ? 100 : null,
    })
  }
  expect(await a.medicalHold()).toBe(true)
  expect(await a.setting('reminders', null)).toEqual({ ...DEFAULT_REMINDER, enabled: false })
  setDay(leap)
  await sample()
  expect(await a.claimCelebration('guest', leap)).toBe(false)
  expect(planLabel((await a.plans('guest')).plans[0])).toContain('上限')
  await create(ordinary('2024-03-03'))
  setDay('2024-03-03')
  expect(await a.medicalHold()).toBe(false)
  expect(await a.setting('reminders', null)).toEqual({ ...DEFAULT_REMINDER, enabled: false })
})
it('requires native alarm readback before commit and reports the durable off state across failure and retry (controlled driver)', async () => {
  const enabled = { ...DEFAULT_REMINDER, enabled: true }
  let status: NativeReminderStatus = {
    permission: 'granted',
    runtimeGranted: true,
    pendingAlarm: true,
    nextAt: 42,
    enabled: true,
    config: enabled,
  }
  let off = false
  const reserve = vi.fn(async () => {
      off = true
      return true
    }),
    commit = vi.fn(async () => 17)
  const driver = {
    lock: <T>(f: () => Promise<T>) => f(),
    read: async () => status,
    configure: vi.fn(async () => ({ permission: 'granted' })),
  }
  await expect(withMedicalSilence(reserve, commit, driver)).rejects.toThrow('取消未核实')
  expect(off).toBe(true)
  expect(commit).not.toHaveBeenCalled()
  driver.configure.mockImplementation(async () => {
    status = {
      ...status,
      enabled: false,
      pendingAlarm: false,
      nextAt: 0,
      config: { ...enabled, enabled: false },
    }
    return { permission: 'granted' }
  })
  await expect(
    withMedicalSilence(
      reserve,
      async () => {
        throw new Error('limit')
      },
      driver,
    ),
  ).rejects.toThrow('提醒已暂停')
  expect(await withMedicalSilence(reserve, commit, driver)).toBe(17)
  expect(commit).toHaveBeenCalledTimes(1)
})
it('reads original v3/v4, signs all v5 semantics, rejects unknown/tampered/forked data and preserves later revisions on directed undo', async () => {
  for (const [raw, version] of [
    [v3, 3],
    [v4, 4],
  ] as const)
    expect((await a.prepareBackup(owner, JSON.stringify(raw), 'keep')).version).toBe(version)
  expect((await a.exportFile('guest')).version).toBe(4)
  const raw = JSON.stringify(v5),
    p = await a.prepareBackup(owner, raw, 'keep')
  expect(p.planCount).toBe(4)
  expect(p.hold).toBe(true)
  const id = await a.commitBackup(p, raw)
  expect(await b.commitBackup(p, raw)).toBe(id)
  const file = await a.exportFile('guest')
  expect(file.version).toBe(5)
  const target = await fresh(),
    binding = await target.bindProfile('guest'),
    external = JSON.stringify(file)
  await target.commitBackup(await target.prepareBackup(binding, external, 'keep'), external)
  for (const date of [feb, leap, march, '2024-03-10', '2025-01-01'])
    expect(await evaluateDay(date, target)).toEqual(await evaluateDay(date))
  const before = await state()
  for (const bad of [
    JSON.stringify({ ...v5, version: 6 }),
    JSON.stringify({ ...v5, sha256: '0'.repeat(64) }),
    await sign({
      ...v5,
      planRevisions: v5.planRevisions.map((r, i) => (i === 1 ? { ...r, date: leap } : r)),
    }),
    await sign({
      ...v5,
      planRevisions: v5.planRevisions.map((r, i) => (i === 0 ? { ...r, scope: 'new-scope' } : r)),
    }),
    await sign({
      ...v5,
      planRevisions: v5.planRevisions.map((r, i) => (i === 0 ? { ...r, amountMl: 456 } : r)),
    }),
  ])
    await expect(a.prepareBackup(owner, bad, 'replace')).rejects.toThrow()
  expect(await state()).toEqual(before)
  for (const f of [v3, v4]) {
    const text = JSON.stringify(f)
    await a.commitBackup(await a.prepareBackup(owner, text, 'replace'), text)
  }
  expect((await a.plans('guest')).journal).toEqual(v5.planRevisions)
  const rollback = await a.previewImportRestore(owner, id!)
  await a.commitPlan(
    await preview({
      kind: 'edit',
      id: v5.planRevisions[0].id,
      revision: 1,
      input: ordinary(leap, 'water', 700),
    }),
  )
  await expect(a.restoreImport(rollback)).rejects.toThrow('已有修改')
  const point = (await target.importPoints(binding))[0]
  await target.restoreImport(await target.previewImportRestore(binding, point.id))
  expect((await target.plans('guest')).plans).toEqual([])
  expect((await target.plans('guest')).journal.filter((p) => p.deleted)).toHaveLength(4)
  await expect(target.prepareBackup(binding, raw, 'replace')).resolves.toMatchObject({ changed: 0 })
})
it('old UI/build rejects a v5 ledger and a v5 external file, preserves the original database and old export', async () => {
  const raw = JSON.stringify(v5)
  const oldRepo = await fresh((await a.db).name, false)
  await expect(oldRepo.previewImport('guest', raw)).rejects.toThrow('v5')
  await create(ordinary(leap))
  const before = await state()
  await expect(oldRepo.bindProfile('guest')).rejects.toThrow('v5')
  await expect(oldRepo.setSetting('poseEnabled', true)).rejects.toThrow('v5')
  await expect(oldRepo.add('guest', 1)).rejects.toThrow('v5')
  await expect(oldRepo.setGoal('guest', 400)).rejects.toThrow()
  await expect(oldRepo.exportFile('guest')).rejects.toThrow('v5')
  const reopened = new Repository((await a.db).name, false)
  opened.push(reopened)
  await expect(reopened.initialize()).rejects.toThrow('v5')
  expect(await state()).toEqual(before)
  expect(evaluate([], feb, emptyAmounts()).goalMl).toBeNull()
})
it('replays the original interleaved audit order, rejects a backdated revision and protects a v4 undo after takeover', async () => {
  const one = await create(ordinary(leap)),
    two = await create(paused(march))
  await a.commitPlan(await preview({ kind: 'edit', id: one.id, revision: 1, input: ordinary(leap, 'known') }))
  const source = await a.exportFile('guest')
  if (source.version !== 5) throw new Error('expected v5')
  const target = await fresh(),
    binding = await target.bindProfile('guest')
  const raw = JSON.stringify(source)
  await target.commitBackup(await target.prepareBackup(binding, raw, 'keep'), raw)
  expect((await target.plans('guest')).journal.map((p) => p.id)).toEqual([one.id, two.id, one.id])
  const forged = await sign({
    ...source,
    planRevisions: source.planRevisions.map((p) =>
      p.revision === 2 ? { ...p, changedAt: Date.parse('2024-03-09T12:00:00Z') } : p,
    ),
  })
  await expect(target.prepareBackup(binding, forged, 'replace')).rejects.toThrow('已经生效')
  const next = await fresh(),
    other = await next.bindProfile('guest'),
    oldFile = JSON.stringify({ ...v3, entities: [old(feb)] })
  const id = await next.commitBackup(await next.prepareBackup(other, oldFile, 'keep'), oldFile)
  await next.commitPlan(
    await next.previewPlan({
      id: 'new-policy',
      binding: other,
      action: { kind: 'create', input: ordinary(leap) },
    }),
  )
  await expect(next.previewImportRestore(other, id!)).rejects.toThrow('已生效旧目标')
  const occupied = await fresh(),
    bound = await occupied.bindProfile('guest')
  setDay(leap)
  await occupied.record(createDrinkCommand(bound, 10))
  await expect(occupied.prepareBackup(bound, raw, 'keep')).rejects.toThrow('独立空白资料')
})
it('a pending controlled permission grant cannot schedule once another connection commits a medical hold', async () => {
  let permit!: () => void,
    requested!: () => void,
    granted = false
  const pending = new Promise<void>((r) => {
    requested = r
  })
  const driver = {
    read: async () => ({
      permission: granted ? 'granted' : 'denied',
      runtimeGranted: granted,
      config: DEFAULT_REMINDER,
      enabled: false,
      pendingAlarm: false,
      nextAt: 0,
    }),
    request: async () => {
      requested()
      await new Promise<void>((r) => {
        permit = r
      })
      granted = true
    },
    configure: vi.fn(async () => ({ permission: 'granted' })),
  }
  const persist = vi.fn(async () => {})
  const task = changeReminder(
    {
      expected: DEFAULT_REMINDER,
      next: { ...DEFAULT_REMINDER, enabled: true },
      profile: 'guest',
      day: '',
      verify: async () => {
        if (await b.medicalHold()) throw new Error('医嘱计划已暂停普通提醒')
      },
      rememberPrevious: async () => {},
      persist,
      authoritative: async () => ({ config: DEFAULT_REMINDER, profile: 'guest', day: '' }),
    },
    driver,
  )
  await pending
  await create({ date: leap, mode: 'medical', scope: 'water', amountMl: null, meaning: null })
  permit()
  await expect(task).rejects.toThrow('医嘱计划')
  expect(driver.configure).not.toHaveBeenCalled()
  expect(persist).not.toHaveBeenCalled()
})
it('refuses to reclassify a recorded effective day after a clock rollback that is still later than plan creation', async () => {
  const planned = await create(ordinary(leap))
  setDay(leap)
  await sample()
  vi.setSystemTime(new Date('2024-02-28T11:00:00Z'))
  await expect(preview({ kind: 'cancel', id: planned.id, revision: 1 })).rejects.toThrow('回拨')
  expect(await evaluateDay(leap)).toMatchObject({ policyId: planned.id, eligibleMl: 250 })
})

describe('C07-R1 detail-only backup projections', () => {
  beforeEach(async () => {
    await create(ordinary(feb, 'water', 200))
  })

  const drink = (amount: number, beverage: 'water' | 'tea') =>
    a.record(createDrinkCommand(owner, amount, { beverage }))

  async function fileWithBeverage(beverage: 'water' | 'tea') {
    const file = await a.exportFile('guest')
    if (file.version !== 5) throw new Error('Expected a v5 goal backup')
    const details = file.entities.flatMap((entry) => {
      if (entry.kind !== 'entry') return []
      const prior = file.details.find((d) => d.entityId === entry.id)
      return [
        {
          ...(prior ?? {
            entityId: entry.id,
            commandId: crypto.randomUUID(),
            recordedAt: entry.occurredAt,
            utcOffsetMinutes: offsetMinutes(entry.occurredAt, entry.timeZone),
            cup: null,
          }),
          beverage,
          beverageSnapshot: snapshotBeverage(beverage),
        },
      ]
    })
    return sign({ ...file, details })
  }

  async function expectDay(date: string, total: number, water: number, unknown = 0) {
    const raw = await evaluateDay(date)
    expect(raw).toMatchObject({
      totalRecordedMl: total,
      eligibleMl: water,
      waterMl: water,
      unknownMl: unknown,
      goalMl: 200,
      scope: 'water',
      reached: water >= 200,
      complete: unknown === 0,
    })
    const execution = await a.reminderView('guest', Date.parse(date + 'T12:00:00Z'), 'UTC')
    expect(execution.facts.days[date]).toBe(water >= 200 ? 'reached' : unknown ? 'unknown' : 'open')
    const days = await a.days('guest', date, date)
    expect(days).toHaveLength(1)
    expect(days[0].evaluation).toEqual(raw)
  }

  async function entitiesAndSync() {
    const db = await a.db
    return Promise.all([a.all('guest'), db.getAll('outbox'), db.get('meta', planKey)])
  }

  async function reopen() {
    const name = (await a.db).name
    for (const repo of opened.splice(0)) await repo.close()
    a = await fresh(name)
  }

  it('reclassifies water as tea on replace and retains the new daily result after reopening and replay', async () => {
    await drink(250, 'water')
    await expectDay(feb, 250, 250)
    const original = await entitiesAndSync()
    const raw = await fileWithBeverage('tea')
    const preview = await a.prepareBackup(owner, raw, 'replace')
    expect(preview).toMatchObject({ changed: 1, conflicts: 1, added: 0 })
    expect(await a.commitBackup(preview, raw)).toBe(preview.command.id)
    await expectDay(feb, 250, 0)
    expect(await entitiesAndSync()).toEqual(original)
    const once = await state()
    await reopen()
    await expectDay(feb, 250, 0)
    expect(await a.commitBackup(preview, raw)).toBe(preview.command.id)
    expect(await state()).toEqual(once)
    await expectDay(feb, 250, 0)
  })

  it('enriches an unknown drink on keep and removes that detail again on restore', async () => {
    const id = await a.add('guest', 250)
    const original = await entitiesAndSync()
    await expectDay(feb, 250, 0, 250)
    const raw = await fileWithBeverage('water')
    const preview = await a.prepareBackup(owner, raw, 'keep')
    expect(preview).toMatchObject({ changed: 1, enriched: 1, added: 0 })
    await a.commitBackup(preview, raw)
    await expectDay(feb, 250, 250)
    await reopen()
    await expectDay(feb, 250, 250)
    const restore = await a.previewImportRestore(owner, preview.command.id)
    await a.restoreImport(restore)
    expect((await a.entries('guest', feb)).find((e) => e.id === id)).toHaveProperty('details', undefined)
    await expectDay(feb, 250, 0, 250)
    expect(await entitiesAndSync()).toEqual(original)
    const once = await state()
    await a.restoreImport(restore)
    await reopen()
    expect(await state()).toEqual(once)
    await expectDay(feb, 250, 0, 250)
  })

  it('restores only the imported classification after a later unrelated tea refreshed that same day', async () => {
    await drink(250, 'water')
    const raw = await fileWithBeverage('tea')
    const preview = await a.prepareBackup(owner, raw, 'replace')
    await a.commitBackup(preview, raw)
    const restore = await a.previewImportRestore(owner, preview.command.id)
    const later = await drink(10, 'tea')
    await expectDay(feb, 260, 0)
    const beforeUndo = await entitiesAndSync()
    await reopen()
    await a.restoreImport(restore)
    await expectDay(feb, 260, 250)
    expect(await entitiesAndSync()).toEqual(beforeUndo)
    expect(await a.entries('guest', feb)).toContainEqual(
      expect.objectContaining({
        id: later,
        amountMl: 10,
        deleted: false,
        details: expect.objectContaining({ beverage: 'tea' }),
      }),
    )
    const once = await state()
    await a.restoreImport(restore)
    await reopen()
    expect(await state()).toEqual(once)
    await expectDay(feb, 260, 250)
  })

  it.each(['import', 'restore'] as const)(
    'rolls back every store if the second day projection fails on %s, then retries once',
    async (direction) => {
      await drink(250, 'water')
      setDay(leap)
      await drink(220, 'water')
      const raw = await fileWithBeverage('tea')
      const preview = await a.prepareBackup(owner, raw, 'replace')
      expect(preview.changed).toBe(2)
      if (direction === 'restore') await a.commitBackup(preview, raw)
      const restore = direction === 'restore' ? await a.previewImportRestore(owner, preview.command.id) : null
      const apply = () => (restore ? a.restoreImport(restore) : a.commitBackup(preview, raw))
      const before = await state()
      const dates: string[] = []
      const original = IDBObjectStore.prototype.put
      const fault = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        v,
        key,
      ) {
        if (this.name === 'days') {
          dates.push(v.date)
          if (dates.length === 2) throw new DOMException('合成第二日统计写入失败', 'QuotaExceededError')
        }
        return original.call(this, v, key)
      })
      await expect(apply()).rejects.toThrow('第二日统计写入失败')
      fault.mockRestore()
      expect(dates.sort()).toEqual([feb, leap])
      await reopen()
      expect(await state()).toEqual(before)
      await expectDay(feb, 250, restore ? 0 : 250)
      await expectDay(leap, 220, restore ? 0 : 220)
      await apply()
      await expectDay(feb, 250, restore ? 250 : 0)
      await expectDay(leap, 220, restore ? 220 : 0)
      const once = await state()
      await apply()
      expect(await state()).toEqual(once)
    },
  )

  it('reads a persisted pre-fix day with stale water amounts from its current details after reopening', async () => {
    await drink(250, 'tea')
    const db = await a.db
    const [day] = await db.getAll('days')
    // Exact shape of a reviewed-build cache left behind by a water-to-tea replacement.
    const { key, profile, date, totalMl, entryTotalMl, entryCount, goalMl } = day
    await db.put('days', {
      key,
      profile,
      date,
      totalMl,
      entryTotalMl,
      entryCount,
      goalMl,
      amounts: { totalRecordedMl: 250, waterMl: 250, unknownMl: 0 },
    })
    const original = await entitiesAndSync()
    await reopen()
    await expectDay(feb, 250, 0)
    expect(await entitiesAndSync()).toEqual(original)
  })
})
