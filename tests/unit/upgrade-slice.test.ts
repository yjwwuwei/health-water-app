import { expect, it } from 'vitest'
import { Repository } from '../../src/data/repository'
import history from '../../contracts/v3-history.json'
import { createDrinkCommand } from '../../src/application/record-drink'
it('keeps the live daily total when a backup carries another legacy ID deleted on the same date', async () => {
  const repo = new Repository('legacy-ids-' + crypto.randomUUID(), true)
  try {
    await repo.initialize({ records: [], settings: [], localStorage: null })
    const live = history.entities.find((e) => e.kind === 'legacy')!
    const backup = (rows: typeof history.entities) => JSON.stringify({ ...history, entities: rows })
    await repo.importBackup('guest', backup([live]), 'keep')
    const deleted = { ...live, id: 'older-summary', deleted: true, version: 2 }
    expect(await repo.previewImport('guest', backup([deleted]))).toMatchObject({ added: 1, conflicts: 0 })
    await repo.importBackup('guest', backup([deleted]), 'replace')
    expect(await repo.all('guest')).toEqual(expect.arrayContaining([live, deleted]))
    const days = await repo.days('guest', live.date, live.date)
    expect(days[0].totalMl).toBe(live.amountMl)
  } finally {
    await repo.close()
  }
})

it('opens a populated v3 ledger without rewriting old facts, queue IDs, settings or original backup', async () => {
  const name = 'upgrade-' + crypto.randomUUID(),
    v3 = new Repository(name),
    vnext = new Repository(name, true)
  try {
    await v3.initialize({ records: [], settings: [{ key: 'goal', value: 1550 }], localStorage: null })
    await v3.importBackup('guest', JSON.stringify(history), 'keep')
    await v3.add('user:fixture', 321)
    await v3.setSetting('poseEnabled', true)
    const before = await v3.all('guest'),
      queue = await v3.pending('user:fixture'),
      original = await v3.originalBackup()
    await vnext.initialize()
    expect(await vnext.all('guest')).toEqual(before)
    expect(await vnext.originalBackup()).toEqual(original)
    expect(await vnext.setting('poseEnabled', false)).toBe(true)
    expect(await vnext.goal('guest')).toBe(1550)
    await vnext.record(createDrinkCommand(await vnext.bindProfile('guest'), 100))
    await expect(vnext.bindProfile('user:fixture')).rejects.toThrow()
    expect(await v3.pending('user:fixture')).toEqual(queue)
    expect((await v3.all('guest')).filter((row) => before.some((e) => e.id === row.id))).toEqual(before)
    expect((await vnext.db).version).toBe(1)
  } finally {
    await v3.close()
    await vnext.close()
  }
})

it('stops on a missing identity and explicitly merges a checked backup while retaining readable rows', async () => {
  const name = 'continuity-' + crypto.randomUUID(),
    a = new Repository(name, true),
    b = new Repository(name, true)
  try {
    await a.initialize({ records: [], settings: [], localStorage: null })
    const owner = await a.bindProfile('guest')
    await a.record(createDrinkCommand(owner, 81))
    const backup = JSON.stringify(await a.exportFile('guest'))
    await a.record(createDrinkCommand(owner, 92))
    await (await a.db).delete('meta', 'vnext:identity')
    await expect(b.initialize()).rejects.toThrow('账本标识')
    await expect(b.recoverLocalBackup(backup.replace('81', '82'))).rejects.toThrow()
    await expect(b.initialize()).rejects.toThrow('账本标识')
    await b.recoverLocalBackup(backup)
    await b.initialize()
    expect((await b.all('guest')).map((e) => e.amountMl).sort()).toEqual([81, 92])
  } finally {
    await a.close()
    await b.close()
  }
})
