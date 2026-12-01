import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Repository } from '../../src/data/repository'
import { stores } from '../../src/data/database'
import { createDrinkCommand } from '../../src/application/record-drink'
import type { ProfileBinding } from '../../src/core/drink-contract'
import {
  filterHistory,
  moveOccurrence,
  type HistoryAction,
  type HistoryCommand,
} from '../../src/core/history'
import type { DrinkEntry } from '../../src/core/types'
import { detailKey, recoveryKey } from '../../src/data/local-details'

let a: Repository, b: Repository, owner: ProfileBinding
beforeEach(async () => {
  const name = 'core06-' + crypto.randomUUID()
  a = new Repository(name, true)
  b = new Repository(name, true)
  await a.initialize({ records: [], settings: [], localStorage: null })
  owner = await a.bindProfile('guest')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await a.close()
  await b.close()
})
const cmd = (action: HistoryAction): HistoryCommand => ({ id: crypto.randomUUID(), binding: owner, action })
async function record(at = '2024-02-29T23:15:43.123Z', amount = 250, zone = 'UTC') {
  return a.record(
    createDrinkCommand(owner, amount, {
      occurredAt: Date.parse(at),
      timeZone: zone,
      cup: (await a.cups('guest'))[1],
    }),
  )
}
const target = (id: string, version = 1) => ({ id, version })
async function state(repo = a) {
  const tx = (await repo.db).transaction(stores, 'readonly')
  return Promise.all(stores.map((s) => tx.objectStore(s).getAll()))
}
it('previews across leap/month boundaries without writes, then keeps ID, snapshots and versioned undo', async () => {
  const id = await record(),
    db = await a.db
  await db.put('meta', {
    key: recoveryKey('guest', 'tombstone'),
    value: { originalId: 'tombstone', entityId: id },
  })
  const before = await state()
  const plan = await a.previewHistory(
    cmd({
      kind: 'edit',
      target: target(id),
      amountMl: 250,
      occurredAt: Date.parse('2024-03-01T00:15:43.123Z'),
      timeZone: 'Asia/Kathmandu',
    }),
  )
  expect(plan.days.map(({ date, before, after, goal }) => ({ date, before, after, goal }))).toEqual([
    { date: '2024-02-29', before: 250, after: 0, goal: null },
    { date: '2024-03-01', before: 0, after: 250, goal: null },
  ])
  expect(await state()).toEqual(before)
  const receipt = await a.commitHistory(plan)
  expect(await a.entries('guest', '2024-03-01')).toMatchObject([
    { id, version: 2, source: 'manual', details: { utcOffsetMinutes: 345, cup: { label: '日常马克杯' } } },
  ])
  await a.undoEdit('guest', receipt.edit!)
  expect(await a.entries('guest', '2024-02-29')).toMatchObject([
    { id, version: 3, amountMl: 250, details: { utcOffsetMinutes: 0 } },
  ])
  expect((await db.get('meta', recoveryKey('guest', 'tombstone')))?.value).toEqual({
    originalId: 'tombstone',
    entityId: id,
  })
  expect(await a.entries('guest', '2024-03-01')).toEqual([])
})
it('uses natural dates, original time zone, exact sub-minute time, and rejects DST gaps and overlaps', async () => {
  const id = await record('2023-12-31T06:07:23.451Z', 99, 'Asia/Kathmandu')
  const change = await a.previewHistory(cmd({ kind: 'shift', targets: [target(id)], days: 1 }))
  expect(change.changes[0].after).toEqual({
    timeZone: 'Asia/Kathmandu',
    occurredAt: Date.parse('2024-01-01T06:07:23.451Z'),
    date: '2024-01-01',
    amountMl: 99,
  })
  const gap = await record('2024-03-09T07:30:00Z', 100, 'America/New_York')
  const overlap = await record('2024-11-02T05:30:00Z', 100, 'America/New_York')
  const invalid = await a.previewHistory(
    cmd({ kind: 'shift', targets: [target(id), target(gap), target(overlap)], days: 1 }),
  )
  expect(invalid.problems).toHaveLength(2)
  expect(invalid.problems.join(' ')).toMatch(/没有这个当地时刻/)
  expect(invalid.problems.join(' ')).toMatch(/出现两次/)
  const old = await state()
  await expect(a.commitHistory(invalid)).rejects.toThrow()
  expect(await state()).toEqual(old)
  const across = await record('2024-03-09T17:00:00Z', 100, 'America/New_York')
  const regular = await a.previewHistory(cmd({ kind: 'shift', targets: [target(across)], days: 1 }))
  expect(regular.changes[0].after.occurredAt - regular.changes[0].before.occurredAt).toBe(23 * 3600000)
})
it('previews established goal policies and protects both duplicate commands and a stale single edit', async () => {
  const db = await a.db
  for (const [date, amountMl] of [
    ['2024-02-01', 200],
    ['2024-03-01', 300],
  ] as const)
    await db.put('entities', {
      id: 'goal-' + date,
      date,
      amountMl,
      kind: 'goal',
      profile: 'guest',
      deleted: false,
      updatedAt: 1,
      version: 1,
    })
  const id = await record(),
    at = Date.parse('2024-03-01T14:00:00Z')
  const command = cmd({ kind: 'edit', target: target(id), amountMl: 250, timeZone: 'UTC', occurredAt: at })
  const plan = await a.previewHistory(command)
  expect(plan.days.map((d) => [d.before, d.after, d.goal])).toEqual([
    [250, 0, 200],
    [0, 250, 300],
  ])
  const receipt = await a.commitHistory(plan)
  expect(await b.commitHistory(plan)).toEqual(receipt)
  const different = {
    ...plan,
    command: {
      ...command,
      action: { kind: 'edit' as const, target: target(id), amountMl: 500, timeZone: 'UTC', occurredAt: at },
    },
  }
  await expect(a.commitHistory(different)).rejects.toThrow('同一操作标识')
  const next = await a.previewHistory(
    cmd({ kind: 'edit', target: target(id, 2), amountMl: 280, timeZone: 'UTC', occurredAt: at }),
  )
  await b.remove('guest', id, 2)
  await expect(a.commitHistory(next)).rejects.toThrow('已删除')
  await expect(a.undoEdit('guest', receipt.edit!)).rejects.toThrow()
  expect(await a.historySnapshots('guest')).toEqual([])
})
it('checks the fixed versions, other day totals, deletion and binding generation inside the write transaction', async () => {
  const id = await record(),
    move = cmd({ kind: 'shift', targets: [target(id)], days: 1 })
  const plan = await a.previewHistory(move)
  await record('2024-03-01T04:00:00Z', 111)
  await expect(a.commitHistory(plan)).rejects.toThrow('重新预览')
  const updated = await a.previewHistory(move)
  await b.edit('guest', id, 310)
  await expect(a.commitHistory(updated)).rejects.toThrow('已变更')
  const valid = await a.previewHistory(cmd({ kind: 'shift', targets: [target(id, 2)], days: 1 }))
  const db = await b.db
  await db.put('meta', {
    key: 'binding:vnext-local',
    value: { ...owner, profileGeneration: owner.profileGeneration + 1 },
  })
  await expect(a.commitHistory(valid)).rejects.toThrow('资料已切换')
  await db.put('meta', { key: 'binding:vnext-local', value: owner })
  await b.remove('guest', id)
  await expect(a.commitHistory(valid)).rejects.toThrow('已删除')
  expect(await a.historySnapshots('guest')).toEqual([])
})
it.each(['snapshot', 'second entity', 'receipt'])(
  'rolls back every store on %s failure; retry and restore are idempotent across connections',
  async (point) => {
    const one = await record(),
      two = await record('2024-02-28T04:00:00Z', 111),
      db = await a.db
    await db.put('meta', { key: recoveryKey('guest', 'old'), value: { originalId: 'old', entityId: one } })
    const plan = await a.previewHistory(cmd({ kind: 'shift', targets: [target(one), target(two)], days: 1 })),
      old = await state()
    let writes = 0
    const method = point === 'snapshot' ? 'add' : 'put',
      real = IDBObjectStore.prototype[method]
    const fail = vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (
        (point === 'snapshot' && this.name === 'backups') ||
        (point === 'second entity' && this.name === 'entities' && ++writes === 2) ||
        (point === 'receipt' && this.name === 'meta' && String(value.key).startsWith('history-command:'))
      )
        throw new DOMException('合成空间不足', 'QuotaExceededError')
      return real.call(this, value, key)
    })
    await expect(a.commitHistory(plan)).rejects.toThrow('空间不足')
    fail.mockRestore()
    expect(await state()).toEqual(old)
    await Promise.all([a.commitHistory(plan), b.commitHistory(plan)])
    expect(await b.historySnapshots('guest')).toMatchObject([
      { id: plan.command.id, count: 2, restored: false },
    ])
    const snap = (await db.getAll('backups')).find((x) => x.id.startsWith('history-shift:'))!
    expect(snap.payload).toMatchObject({
      changes: [
        { before: { id: one, version: 1 }, details: { cup: { label: '日常马克杯' } } },
        { before: { id: two } },
      ],
      restorations: [{ originalId: 'old', entityId: one }],
    })
    const reopen = new Repository(db.name, true)
    try {
      const restore = await reopen.previewHistory(cmd({ kind: 'restore', snapshotId: plan.command.id }))
      await Promise.all([b.commitHistory(restore), reopen.commitHistory(restore)])
      await a.commitHistory(plan)
      expect(await a.entries('guest', '2024-02-29')).toMatchObject([{ id: one, version: 3 }])
      expect(await a.entries('guest', '2024-02-28')).toMatchObject([{ id: two, version: 3 }])
      expect(await a.historySnapshots('guest')).toMatchObject([{ restored: true }])
    } finally {
      await reopen.close()
    }
  },
)
it('aborts the strict transaction on an asynchronously rejected IDB request after the snapshot and first entity', async () => {
  const one = await record(),
    two = await record()
  const plan = await a.previewHistory(cmd({ kind: 'shift', targets: [target(one), target(two)], days: 1 }))
  const old = await state(),
    put = IDBObjectStore.prototype.put
  let entities = 0
  const fault = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'entities' && ++entities === 2) return this.add(value)
    return key === undefined ? put.call(this, value) : put.call(this, value, key)
  })
  await expect(a.commitHistory(plan)).rejects.toMatchObject({ name: 'ConstraintError' })
  fault.mockRestore()
  expect(await state()).toEqual(old)
  await b.commitHistory(plan)
  expect(await a.entries('guest', '2024-03-01')).toHaveLength(2)
})
it.each(['edit', 'delete', 'detail', 'source'])(
  'refuses whole-snapshot restoration after a later %s',
  async (kind) => {
    const one = await record(),
      two = await record()
    const plan = await a.previewHistory(cmd({ kind: 'shift', targets: [target(one), target(two)], days: -1 }))
    await a.commitHistory(plan)
    const restore = await a.previewHistory(cmd({ kind: 'restore', snapshotId: plan.command.id }))
    if (kind === 'edit') await b.edit('guest', one, 270)
    else if (kind === 'delete') await b.remove('guest', one)
    else if (kind === 'source') {
      const db = await b.db
      const latest = (await db.get('entities', ['guest', one])) as DrinkEntry
      await db.put('entities', { ...latest, source: 'pose' })
    } else {
      const db = await b.db
      await db.delete('meta', detailKey('guest', one))
    }
    const old = await state()
    await expect(a.commitHistory(restore)).rejects.toThrow()
    expect(await state()).toEqual(old)
  },
)
it('pages by profile/date without dropping equal-date keys; frozen labels, unknown fields and literal search do not write', async () => {
  const id = await record()
  const db = await a.db
  const entry = (await db.get('entities', ['guest', id])) as DrinkEntry
  const tx = db.transaction('entities', 'readwrite')
  for (let i = 0; i < 207; i++) await tx.store.put({ ...entry, id: 'seed-' + i })
  await tx.store.put({ ...entry, id: 'elsewhere', profile: 'user:test' })
  await tx.store.put({ ...entry, id: 'missing-source', source: undefined } as unknown as DrinkEntry)
  await tx.store.put({
    kind: 'legacy',
    id: 'legacy',
    date: entry.date,
    originalDate: entry.date,
    origin: 'utc',
    amountMl: 49,
    deleted: false,
    profile: 'guest',
    version: 1,
    updatedAt: 1,
  })
  await tx.done
  const cup = (await a.cups('guest'))[1]
  await a.saveCup('guest', { ...cup, label: '新名字', archivedAt: Date.now() })
  const first = await a.historyPage('guest', '2024-02-01', '2024-02-29'),
    second = await a.historyPage('guest', '2024-02-01', '2024-02-29', first.next)
  const rows = [...first.rows, ...second.rows]
  expect(new Set(rows.map((r) => r.id)).size).toBe(210)
  expect(second.next).toBeUndefined()
  const prior = await state()
  expect(
    filterHistory(rows, { beverage: 'water', source: 'manual', text: '日常马克杯' }).map((e) => e.id),
  ).toEqual([id])
  expect(filterHistory(rows, { beverage: '', source: '', text: '.*' })).toEqual([])
  expect(
    filterHistory(rows, { beverage: 'legacy-unspecified', source: 'unknown', text: '' })
      .map((x) => x.id)
      .sort(),
  ).toEqual(['legacy', 'missing-source'])
  expect(await state()).toEqual(prior)
  const invalid = await a.previewHistory(
    cmd({ kind: 'shift', targets: [target('legacy'), target(id)], days: -1 }),
  )
  expect(invalid.problems).toHaveLength(1)
  await expect(a.commitHistory(invalid)).rejects.toThrow()
  await expect(
    a.previewHistory(cmd({ kind: 'shift', targets: rows.slice(0, 101).map((x) => target(x.id)), days: 1 })),
  ).rejects.toThrow('100')
  expect(() => moveOccurrence(entry, { kind: 'shift', days: 100000, targets: [] })).toThrow('未来')
})
