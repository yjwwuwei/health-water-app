import { expect, it } from 'vitest'
import { Repository } from '../../src/data/repository'
import { createDrinkCommand } from '../../src/application/record-drink'
import { parseLocalBackup } from '../../src/core/drink-contract'
it('guards edit undo by revision and restores a deletion exactly once under a new ID', async () => {
  const repo = new Repository('recover-' + crypto.randomUUID(), true)
  try {
    const owner = await repo.bindProfile('guest')
    const command = createDrinkCommand(owner, 250, { cup: (await repo.cups('guest'))[1] })
    const id = await repo.record(command)
    const oldFile = JSON.stringify(await repo.exportFile('guest'))
    const edit = await repo.edit('guest', id, 333)
    await repo.undoEdit('guest', edit)
    await expect(repo.undoEdit('guest', edit)).rejects.toThrow('再次变更')
    expect((await repo.all('guest'))[0]).toMatchObject({ version: 3, amountMl: 250 })
    const version = await repo.remove('guest', id, 3)
    const restored = await Promise.all([
      repo.restoreDeleted('guest', id, version!),
      repo.restoreDeleted('guest', id, version!),
    ])
    expect(restored[0]).not.toBe(id)
    expect(restored[1]).toBe(restored[0])
    await repo.importBackup('guest', oldFile, 'replace')
    const data = parseLocalBackup(JSON.stringify(await repo.exportFile('guest')))
    expect(data.entities).toHaveLength(2)
    expect(data.entities.find((e) => e.id === id)).toMatchObject({ deleted: true })
    expect(data.entities.find((e) => e.id === restored[0])).toMatchObject({
      deleted: false,
      amountMl: 250,
      occurredAt: command.occurredAt,
    })
    expect(data.restorations).toEqual([{ entityId: restored[0], originalId: id }])
    expect(data.details.find((e) => e.entityId === restored[0])?.cup?.label).toBe('日常马克杯')
  } finally {
    await repo.close()
  }
})
