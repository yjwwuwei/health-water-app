import { expect, it, vi } from 'vitest'
import vectors from '../../contracts/time-vectors.json'
import { resolveWallTime, wallTimeChoices } from '../../src/core/wall-time'
import { createDrinkCommand } from '../../src/application/record-drink'
import { Repository } from '../../src/data/repository'
it.each(vectors)('resolves $wall in $zone explicitly', ({ wall, zone, utc }) => {
  const choices = wallTimeChoices(wall, zone)
  expect(choices.map((c) => new Date(c.at).toISOString())).toEqual(utc)
  if (choices.length !== 1) expect(() => resolveWallTime(wall, zone)).toThrow()
  for (const choice of choices) expect(resolveWallTime(wall, zone, String(choice.offset))).toBe(choice.at)
})
it('keeps leap-day membership and operation order across travel, rollback and two connections', async () => {
  const name = 'fixture-' + crypto.randomUUID(),
    a = new Repository(name),
    b = new Repository(name)
  const time = Date.parse('2024-03-01T00:01:00Z')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(time)
  try {
    await a.initialize({ records: [], settings: [], localStorage: null })
    const owner = await a.bindProfile('user:fixture')
    await a.record(createDrinkCommand(owner, 120, { timeZone: 'Asia/Shanghai' }))
    clock.mockReturnValue(time - 120000)
    await b.record(createDrinkCommand(owner, 90, { timeZone: 'America/Los_Angeles' }))
    expect((await a.pending('user:fixture')).map((op) => [op.order, op.entity.date])).toEqual([
      [1, '2024-03-01'],
      [2, '2024-02-29'],
    ])
    expect((await b.entries('user:fixture', '2024-03-01'))[0].amountMl).toBe(120)
  } finally {
    clock.mockRestore()
    await a.close()
    await b.close()
  }
})
