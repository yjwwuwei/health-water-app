import { expect, it, vi } from 'vitest'
import { BootAttempt } from '../../src/core/startup'
import { Repository } from '../../src/data/repository'
import history from '../../contracts/v3-history.json'
import { createDrinkCommand } from '../../src/application/record-drink'
it('enriches matching v3 facts from a checked v4 backup on keep and preserves the command receipt', async () => {
  const source = new Repository('rich-' + crypto.randomUUID(), true),
    target = new Repository('partial-' + crypto.randomUUID(), true)
  try {
    const command = createDrinkCommand(await source.bindProfile('guest'), 250, {
      cup: (await source.cups('guest'))[1],
    })
    const id = await source.record(command)
    const v3 = await source.export('guest')
    await target.importBackup('guest', JSON.stringify(v3), 'keep')
    const original = await target.all('guest')
    const full = JSON.stringify(await source.exportFile('guest'))
    expect(await target.previewImport('guest', full)).toMatchObject({ enriched: 1, conflicts: 0 })
    await target.importBackup('guest', full, 'keep')
    expect(await target.previewImport('guest', full)).toMatchObject({ identical: 1, enriched: 0 })
    expect(await target.record({ ...command, ...(await target.bindProfile('guest')) })).toBe(id)
    expect(await target.all('guest')).toEqual(original)
    const saved = await target.exportFile('guest')
    expect(saved.version === 4 && saved.details[0].cup?.label).toBe('日常马克杯')
    const foreign = JSON.stringify({
      ...v3,
      entities: v3.entities.map((row) => ({ ...row, profile: 'user:other' })),
    })
    await expect(target.importBackup('guest', foreign, 'replace')).rejects.toThrow('当前资料')
    expect(await target.all('guest')).toEqual(original)
  } finally {
    await source.close()
    await target.close()
  }
})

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

it('refuses a late startup binding after another window has switched away and back', async () => {
  const name = 'synthetic-scope-' + crypto.randomUUID()
  const slow = new Repository(name),
    other = new Repository(name)
  const boot = new BootAttempt(1, () => {})
  try {
    await other.initialize({ records: [], settings: [], localStorage: null })
    await other.bindProfile('guest')
    await slow.initialize(undefined, boot)
    await other.bindProfile('user:fixture')
    const returned = await other.bindProfile('guest')
    await expect(slow.bindProfile('guest', boot)).rejects.toThrow('资料已切换')
    expect(await other.currentBinding('guest')).toEqual(returned)
  } finally {
    await slow.close()
    await other.close()
  }
})

it('rolls the identity acknowledgement, new rows and import point back together', async () => {
  const source = new Repository('recover-source-' + crypto.randomUUID(), true)
  const target = new Repository('recover-target-' + crypto.randomUUID(), true)
  try {
    const empty = { records: [], settings: [], localStorage: null }
    await source.initialize(empty)
    await target.initialize(empty)
    await source.record(createDrinkCommand(await source.bindProfile('guest'), 172))
    const owner = await target.bindProfile('guest')
    const raw = JSON.stringify(await source.exportFile('guest'))
    await (await target.db).delete('meta', 'vnext:identity')
    const preview = await target.previewRecoveryFile(raw)
    const put = IDBObjectStore.prototype.put
    const injection = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (this.name === 'meta' && value.key === 'vnext:identity')
        throw new DOMException('fixture', 'QuotaExceededError')
      return put.call(this, value, key)
    })
    try {
      await expect(target.recoverLocalBackup(raw, preview)).rejects.toMatchObject({
        name: 'QuotaExceededError',
      })
    } finally {
      injection.mockRestore()
    }
    expect(await target.all('guest')).toEqual([])
    expect(await target.importPoints(owner)).toEqual([])
    expect(await (await target.db).get('meta', 'vnext:identity')).toBeUndefined()
    await target.recoverLocalBackup(raw, preview)
    expect(await target.all('guest')).toEqual(await source.all('guest'))
    expect(await target.importPoints(owner)).toHaveLength(1)
  } finally {
    await source.close()
    await target.close()
  }
})

it('checks identity and captures the current binding on mount after standalone initialization', async () => {
  const repo = new Repository('synthetic-remount-' + crypto.randomUUID())
  try {
    await repo.initialize({ records: [], settings: [], localStorage: null })
    await repo.bindProfile('guest')
    await repo.bindProfile('user:fixture')
    const binding = await repo.bindProfile('guest')
    const boot = new BootAttempt(1, () => {})
    await repo.initialize(undefined, boot)
    expect(boot.expectedBinding).toEqual(binding)
    expect(await repo.bindProfile('guest', boot)).toEqual(binding)
    expect(boot.trace.map((row) => row.stage)).toEqual(['open', 'identity', 'migration', 'binding'])
  } finally {
    await repo.close()
  }
})
