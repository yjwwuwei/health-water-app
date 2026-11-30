import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Repository } from '../../src/data/repository'
import { createDrinkCommand } from '../../src/application/record-drink'
import { localDate } from '../../src/core/dates'

let repo: Repository
beforeEach(async () => {
  repo = new Repository('commands-' + crypto.randomUUID())
  await repo.initialize({ records: [], settings: [], localStorage: null })
})
afterEach(() => repo.close())
it('serializes concurrent replays, preserves independent commands and fences switched profiles', async () => {
  const a = await repo.bindProfile('user:A')
  const command = createDrinkCommand(a, 250)
  const [first, replay] = await Promise.all([repo.record(command), repo.record(command)])
  expect(replay).toBe(first)
  expect(await repo.record(createDrinkCommand(a, 250))).not.toBe(first)
  expect(await repo.pending('user:A')).toHaveLength(2)
  await repo.remove('user:A', first)
  expect(await repo.record(command)).toBe(first)
  expect(await repo.entries('user:A', localDate())).toHaveLength(1)
  await repo.bindProfile('guest')
  await repo.bindProfile('user:A')
  await expect(repo.record(command)).rejects.toThrow('资料已切换')
})
it('rolls back a failed receipt with its entity, outbox and projection, then retries once', async () => {
  const command = createDrinkCommand(await repo.bindProfile('user:A'), 250)
  const real = IDBObjectStore.prototype.put
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'meta' && String(value.key).startsWith('receipt:'))
      throw new DOMException('空间不足', 'QuotaExceededError')
    return real.call(this, value, key)
  })
  await expect(repo.record(command)).rejects.toThrow('空间不足')
  failure.mockRestore()
  expect(await repo.pending('user:A')).toEqual([])
  expect(await repo.entries('user:A', localDate())).toEqual([])
  expect(await repo.days('user:A', localDate(), localDate())).toEqual([])
  const id = await repo.record(command)
  const again = new Repository((await repo.db).name)
  try {
    expect(await again.record(command)).toBe(id)
    expect(await again.pending('user:A')).toHaveLength(1)
  } finally {
    await again.close()
  }
})
