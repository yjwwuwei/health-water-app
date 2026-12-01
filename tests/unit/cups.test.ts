import { expect, it } from 'vitest'
import { Repository } from '../../src/data/repository'
import { createDrinkCommand } from '../../src/application/record-drink'
import { parseLocalBackup } from '../../src/core/drink-contract'
import { portionMl } from '../../src/core/cups'
import { localDate } from '../../src/core/dates'
import history from '../../contracts/v3-history.json'
it('keeps cup snapshots on archive/edit, round-trips a checked backup and fences v3 cloud', async () => {
  const repo = new Repository('cups-' + crypto.randomUUID(), true),
    restored = new Repository('restore-' + crypto.randomUUID(), true)
  const cloud = new Repository('v3-' + crypto.randomUUID())
  try {
    const owner = await repo.bindProfile('guest')
    const cup = {
      ...(await repo.cups('guest'))[1],
      label: '工作茶杯',
      capacityMl: 333,
      beverage: 'tea' as const,
    }
    await repo.saveCup('guest', cup)
    const command = createDrinkCommand(owner, portionMl(cup.capacityMl, 2), { cup })
    const id = await repo.record(command)
    await repo.saveCup('guest', { ...cup, capacityMl: 120, archivedAt: 12345 })
    const data = await repo.exportFile('guest')
    expect(data.version).toBe(4)
    const raw = JSON.stringify(data)
    const full = parseLocalBackup(raw)
    expect(full.details[0]).toMatchObject({
      entityId: id,
      cup: { label: '工作茶杯', capacityMl: 333 },
      beverage: 'tea',
    })
    expect(full.entities[0].amountMl).toBe(167)
    expect(full.cups.find((c) => c.id === cup.id)).toMatchObject({ capacityMl: 120, archivedAt: 12345 })
    await restored.importBackup('guest', raw, 'replace')
    await restored.importBackup('guest', raw, 'replace')
    expect((await restored.exportFile('guest')).entities).toEqual(full.entities)
    expect(await restored.record({ ...command, ...(await restored.bindProfile('guest')) })).toBe(id)
    const before = await restored.exportFile('guest')
    await expect(
      restored.importBackup('guest', raw.replace('工作茶杯', '破损杯'), 'replace'),
    ).rejects.toThrow('校验')
    expect((await restored.exportFile('guest')).entities).toEqual(before.entities)
    await restored.remove('guest', id)
    await restored.importBackup('guest', raw, 'replace')
    expect(await restored.entries('guest', localDate())).toEqual([])
    await expect(cloud.importBackup('user:A', raw, 'replace')).rejects.toThrow()
    expect(await cloud.pending('user:A')).toEqual([])
    await restored.importBackup('guest', JSON.stringify(history), 'keep')
    expect((await restored.all('guest')).find((e) => e.id === 'old-drink')).toMatchObject({
      deleted: true,
      version: 3,
    })
  } finally {
    await repo.close()
    await restored.close()
    await cloud.close()
  }
})
