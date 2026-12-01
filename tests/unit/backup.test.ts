import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { Repository } from '../../src/data/repository'
import { stores } from '../../src/data/database'
import { checksum, detailKey, receiptKey, recoveryKey } from '../../src/data/local-details'
import { backupBytes, backupRows, sha256 } from '../../src/core/backup'
import { parseLocalBackup, type LocalBackup, type ProfileBinding } from '../../src/core/drink-contract'
import { createDrinkCommand } from '../../src/application/record-drink'
import type { Entity, DrinkEntry } from '../../src/core/types'
import history from '../../contracts/v3-history.json'

let source: Repository, target: Repository, other: Repository, owner: ProfileBinding
beforeEach(async () => {
  const name = 'core08-target-' + crypto.randomUUID()
  source = new Repository('core08-source-' + crypto.randomUUID(), true)
  target = new Repository(name, true)
  other = new Repository(name, true)
  await source.bindProfile('guest')
  owner = await target.bindProfile('guest')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all([source.close(), target.close(), other.close()])
})
const record = async (repo: Repository, amount = 220) =>
  repo.record(
    createDrinkCommand(await repo.currentBinding('guest'), amount, {
      occurredAt: Date.parse('2024-02-29T23:15:00Z'),
      timeZone: 'Asia/Kathmandu',
      cup: (await repo.cups('guest'))[1],
    }),
  )
async function state() {
  const tx = (await target.db).transaction(stores, 'readonly')
  return Promise.all(stores.map((s) => tx.objectStore(s).getAll()))
}
const v3 = (entities: Entity[]) => JSON.stringify({ ...history, entities })
const encoded = async (b: LocalBackup) => {
  const body = parseLocalBackup(JSON.stringify(b))
  return JSON.stringify({ ...body, sha256: await checksum(body) })
}
const full = async (repo = source) => parseLocalBackup(JSON.stringify(await repo.exportFile('guest')))
const backup = async () => JSON.stringify(await source.exportFile('guest'))
const prepare = (raw: string, policy: 'keep' | 'replace' = 'keep') => target.prepareBackup(owner, raw, policy)

it('exports one snapshot while records and recovery links are committed on another connection', async () => {
  const id = await record(target)
  const v = await target.remove('guest', id)
  const [first, recovered] = await Promise.all([
    target.exportFile('guest'),
    other.restoreDeleted('guest', id, v!),
  ])
  const [second, newId] = await Promise.all([target.exportFile('guest'), record(other)])
  for (const [file, maybe, needsLink] of [
    [first, recovered, true],
    [second, newId, false],
  ] as const) {
    const b = parseLocalBackup(JSON.stringify(file))
    expect(b.details.map((d) => d.entityId).sort()).toEqual(
      b.entities
        .filter((e) => e.kind === 'entry')
        .map((e) => e.id)
        .sort(),
    )
    if (needsLink)
      expect(Boolean(b.restorations?.some((l) => l.entityId === maybe))).toBe(
        b.entities.some((e) => e.id === maybe),
      )
  }
  expect((await full(target)).entities).toHaveLength(3)
})

it('rejects malformed, oversized, mixed-owner and rehashed illegal data without changing any store', async () => {
  await record(source)
  await record(target)
  const b = await full(),
    old = await state(),
    e = b.entities[0]
  const malformed = [
    '{',
    '{}',
    'x'.repeat(backupBytes + 1),
    JSON.stringify({ ...history, version: 19 }),
    JSON.stringify({ ...history, entities: Array(backupRows + 1).fill(null) }),
    JSON.stringify({ ...history, unexpected: { a: { a: { a: { a: { a: { a: { a: { a: 1 } } } } } } } } }),
    JSON.stringify({ ...history, entities: [{ ...e, profile: 'user:elsewhere' }] }),
    JSON.stringify({ ...history, entities: [{ ...e, origin: 'X'.repeat(513) }] }),
    JSON.stringify({ ...b, sha256: 'bad' }),
  ]
  for (const patch of [
    { entities: [{ ...e, amountMl: -1 }] },
    { entities: [{ ...e, id: '../foo' }] },
    { entities: [{ ...e, version: 1.2 }] },
    { entities: [{ ...e, version: Number.MAX_SAFE_INTEGER }] },
    { entities: [{ ...e, date: '2024-02-31' }] },
    { entities: [{ ...e, unit: 'L' }] },
    { entities: [e, e] },
    { profile: 'user:different' },
    { cups: [b.cups[0], b.cups[0]] },
    { details: [{ ...b.details[0], entityId: 'missing' }] },
    { restorations: [{ entityId: e.id, originalId: 'missing' }] },
    {
      entities: [
        { ...e, deleted: true },
        { ...e, id: 'other', deleted: true },
      ],
      restorations: [
        { entityId: e.id, originalId: 'other' },
        { entityId: 'other', originalId: e.id },
      ],
    },
  ]) {
    const body = { ...b, ...patch }
    malformed.push(JSON.stringify({ ...body, sha256: await sha256(JSON.stringify(body)) }))
  }
  for (const raw of malformed) await expect(prepare(raw)).rejects.toThrow()
  expect(await state()).toEqual(old)
})

it('explains keep/replace, protects tombstones, binds content, policy, scope and concurrent versions', async () => {
  const id = await record(source),
    second = await record(source, 88)
  const early = await backup()
  await target.importBackup('guest', early, 'keep')
  await target.edit('guest', id, 310)
  await source.remove('guest', second)
  const raw = await backup(),
    old = await state(),
    keep = await prepare(raw),
    replace = await prepare(raw, 'replace')
  expect(keep).toMatchObject({ deleted: 1, conflicts: 2, changed: 1 })
  expect(replace).toMatchObject({ deleted: 1, conflicts: 2, changed: 2 })
  expect(await state()).toEqual(old)
  await expect(target.commitBackup(keep, raw + ' ')).rejects.toThrow('文件')
  await expect(
    target.commitBackup({ ...keep, command: { ...keep.command, policy: 'replace' } }, raw),
  ).rejects.toThrow('重新预览')
  await other.edit('guest', id, 311)
  await expect(target.commitBackup(replace, raw)).rejects.toThrow('重新预览')
  const fresh = await prepare(raw, 'replace')
  await target.setSetting('binding:vnext-local', { ...owner, profileGeneration: 2 })
  await expect(target.commitBackup(fresh, raw)).rejects.toThrow('资料已切换')
  owner = await target.currentBinding('guest')
  const current = await prepare(raw, 'keep')
  await target.commitBackup(current, raw)
  expect((await target.all('guest')).find((e) => e.id === id)?.amountMl).toBe(311)
  expect(await prepare(early, 'replace')).toMatchObject({ blocked: 1 })
  const untouched = await record(other, 77)
  expect(await target.commitBackup(current, raw)).toBe(current.command.id)
  expect((await target.all('guest')).some((e) => e.id === untouched && !e.deleted)).toBe(true)
})
it('rechecks a same-day legacy alias and concurrent insert before confirming, and preserves canonical goal tombstones', async () => {
  const legacy = history.entities[1] as Entity
  const raw = v3([legacy])
  const plan = await prepare(raw)
  await other.importBackup('guest', v3([{ ...legacy, id: 'other-aggregate' }]), 'keep')
  await expect(target.commitBackup(plan, raw)).rejects.toThrow('重新预览')
  const replace = await prepare(raw, 'replace')
  expect(replace).toMatchObject({ conflicts: 1, deleted: 1 })
  await target.commitBackup(replace, raw)
  const restore = await target.previewImportRestore(owner, replace.command.id)
  await other.restoreImport(restore)
  expect((await target.all('guest')).filter((e) => !e.deleted).map((e) => e.id)).toEqual([
    restore.copies[0].entityId,
  ])
  const goal = history.entities[2] as Entity
  await target.importBackup('guest', v3([goal]), 'keep')
  const before = await state()
  await expect(prepare(v3([{ ...goal, deleted: true }]))).rejects.toThrow('固定 ID')
  expect(await state()).toEqual(before)
})
it.each(['snapshot', 'second entity', 'detail', 'receipt', 'projection'])(
  'atomically aborts %s and replays the operation exactly once',
  async (point) => {
    await record(source)
    await record(source, 30)
    const raw = await backup(),
      p = await prepare(raw),
      old = await state()
    let writes = 0
    const method = point === 'snapshot' || point === 'receipt' ? 'add' : 'put',
      original = IDBObjectStore.prototype[method]
    const fault = vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (
      this: IDBObjectStore,
      v,
      key,
    ) {
      if (
        (point === 'snapshot' && this.name === 'backups') ||
        (point === 'second entity' && this.name === 'entities' && ++writes === 2) ||
        (point === 'detail' && this.name === 'meta' && String(v.key).startsWith('detail:')) ||
        (point === 'projection' && this.name === 'days') ||
        (point === 'receipt' && this.name === 'meta' && String(v.key).startsWith('backup-command:'))
      )
        throw new DOMException('合成配额故障', 'QuotaExceededError')
      return original.call(this, v, key)
    })
    await expect(target.commitBackup(p, raw)).rejects.toThrow('配额')
    fault.mockRestore()
    expect(await state()).toEqual(old)
    const differentCommand = await prepare(raw)
    const [a, b] = await Promise.all([target.commitBackup(p, raw), other.commitBackup(p, raw)])
    expect(a).toBe(b)
    expect(a).toBe(p.command.id)
    await expect(target.commitBackup(differentCommand, raw)).rejects.toThrow('重新预览')
    const saved = await state(),
      again = await prepare(raw, 'replace')
    expect(again).toMatchObject({ changed: 0, identical: 2 })
    expect(await target.commitBackup(again, raw)).toBeNull()
    const after = await state()
    for (const n of [0, 1, 3, 4, 5]) expect(after[n]).toEqual(saved[n])
    expect(after[2]).toHaveLength(saved[2].length + 1) // only the small no-op command receipt
    const wrong = await prepare(raw, 'replace')
    wrong.command.id = p.command.id
    await expect(target.commitBackup(wrong, raw)).rejects.toThrow('同一操作')
  },
)

async function mixed() {
  const removed = await record(source, 99),
    updated = await record(source, 123)
  await target.importBackup('guest', await backup(), 'keep')
  await source.edit('guest', updated, 400)
  await source.remove('guest', removed)
  const added = await record(source, 50)
  const template = (await source.cups('guest'))[1]
  await source.saveCup('guest', { ...template, label: '合成新杯' })
  const raw = await backup(),
    plan = await prepare(raw, 'replace')
  await target.commitBackup(plan, raw)
  const restore = await other.previewImportRestore(owner, plan.command.id)
  return { removed, updated, added, restore, template }
}
it('restores just one persisted import after reopening, leaves unrelated later rows/cups, versions edits and copies deleted IDs once', async () => {
  const { removed, updated, added, restore, template } = await mixed()
  expect(restore).toMatchObject({ tombstone: 1, previous: 1, copies: [{ originalId: removed }] })
  const unrelated = await record(other, 81)
  await other.saveCup('guest', { ...template, id: 'later-cup' })
  const reopened = new Repository((await target.db).name, true)
  try {
    expect(await reopened.importPoints(owner)).toContainEqual(restore.point)
    const preview = await reopened.previewImportRestore(owner, restore.point.id)
    const old = await state(),
      original = IDBObjectStore.prototype.put
    const fault = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      v,
      key,
    ) {
      if (this.name === 'meta' && String(v.key).startsWith('backup-index:'))
        throw new Error('合成恢复回执故障')
      return original.call(this, v, key)
    })
    await expect(reopened.restoreImport(preview)).rejects.toThrow('恢复回执')
    fault.mockRestore()
    expect(await state()).toEqual(old)
    await Promise.all([target.restoreImport(preview), reopened.restoreImport(preview)])
    const file = await full(target),
      copy = preview.copies[0].entityId
    expect(file.entities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: removed, deleted: true }),
        expect.objectContaining({ id: copy, deleted: false, amountMl: 99 }),
        expect.objectContaining({ id: added, deleted: true, version: 2 }),
        expect.objectContaining({ id: updated, amountMl: 123, version: 3 }),
        expect.objectContaining({ id: unrelated, amountMl: 81, version: 1 }),
      ]),
    )
    expect(file.details.find((d) => d.entityId === copy)?.cup).toEqual(
      file.details.find((d) => d.entityId === removed)?.cup,
    )
    expect(file.restorations).toContainEqual({ originalId: removed, entityId: copy })
    expect(file.cups).toContainEqual(template)
    expect(file.cups.some((c) => c.id === 'later-cup')).toBe(true)
    const once = await state()
    await reopened.restoreImport(preview)
    expect(await state()).toEqual(once)
  } finally {
    await reopened.close()
  }
})
it.each(['edit', 'delete', 'cup', 'link', 'receipt', 'detail'])(
  'rejects the whole restore after a later %s',
  async (change) => {
    const { removed, updated, restore, template } = await mixed()
    const detail = (await full(target)).details.find((d) => d.entityId === updated)!
    if (change === 'edit') await other.edit('guest', updated, 401)
    if (change === 'delete') await other.remove('guest', updated)
    if (change === 'cup') await other.saveCup('guest', { ...template, label: '稍后修改' })
    if (change === 'link') await other.restoreDeleted('guest', removed, 2)
    if (change === 'receipt')
      await other.setSetting(receiptKey('guest', detail.commandId), { entityId: 'another', createdAt: 2 })
    if (change === 'detail') await other.setSetting(detailKey('guest', updated), { ...detail, cup: null })
    const changed = await state()
    await expect(target.restoreImport(restore)).rejects.toThrow('变化')
    expect(await state()).toEqual(changed)
  },
)
it('guards links and command receipts even when only metadata would be imported', async () => {
  const firstFile = await backup()
  const bindingTest = await prepare(firstFile)
  await other.setSetting('vnext:identity', 'second-synthetic-ledger')
  await expect(target.commitBackup(bindingTest, firstFile)).rejects.toThrow('账本标识')
  const id = await record(source),
    deleted = await source.remove('guest', id)
  const copy = await source.restoreDeleted('guest', id, deleted!),
    payload = await full()
  const linked = await encoded(payload),
    unlinked = await encoded({ ...payload, restorations: [] })
  await target.importBackup('guest', unlinked, 'keep')
  const plan = await prepare(linked)
  expect(plan).toMatchObject({ changed: 1, links: 1 })
  await target.commitBackup(plan, linked)
  const restore = await target.previewImportRestore(owner, plan.command.id)
  await other.edit('guest', copy, 700)
  await expect(target.restoreImport(restore)).rejects.toThrow('变化')
  await other.setSetting(recoveryKey('guest', id), { originalId: id, entityId: 'different' })
  await expect(prepare(linked)).rejects.toThrow('关联冲突')
  const d = payload.details[0]
  await other.setSetting(receiptKey('guest', 'other-command'), { entityId: 'taken', createdAt: 1 })
  const bad = await encoded({
    ...payload,
    restorations: [],
    details: [{ ...d, commandId: 'other-command' }, ...payload.details.slice(1)],
  })
  await expect(prepare(bad, 'replace')).rejects.toThrow('命令已绑定')
})

it('repairs a missing receipt on a matching entry; a conflicting receipt blocks even identical data', async () => {
  await record(source)
  const raw = await backup(),
    detail = (await full()).details[0]
  await target.importBackup('guest', raw, 'keep')
  const db = await target.db,
    key = receiptKey('guest', detail.commandId)
  await db.delete('meta', key)
  const preview = await prepare(raw)
  expect(preview).toMatchObject({ enriched: 1, changed: 1 })
  await target.commitBackup(preview, raw)
  expect((await db.get('meta', key))?.value).toMatchObject({ entityId: detail.entityId })
  expect(await prepare(raw)).toMatchObject({ identical: 1, changed: 0 })
  await other.setSetting(key, { entityId: 'another', createdAt: 5 })
  await expect(prepare(raw)).rejects.toThrow('命令已绑定')
})

it('exports complete CSV and date scopes, parses protected literal text with Python csv, preserves unknowns and original UTC dates', async () => {
  const id = await record(target)
  const b = await full(target),
    entry = b.entities[0] as DrinkEntry,
    detail = b.details[0]
  const inputNames = ['=1+1', '+1', '-1', '@sum', '  =2', '\t=3', '\n-4', '\r@x', '中文,"换\n行"']
  const db = await target.db,
    tx = db.transaction(stores, 'readwrite')
  for (let i = 0; i < 220; i++) {
    const name = 'csv-' + String(i).padStart(3, '0')
    await tx.objectStore('entities').put({ ...entry, id: name })
    if (i < inputNames.length)
      await tx.objectStore('meta').put({
        key: detailKey('guest', name),
        value: {
          ...detail,
          entityId: name,
          commandId: name,
          cup: { ...detail.cup!, label: inputNames[i] },
          beverageSnapshot: { ...detail.beverageSnapshot!, label: inputNames[i] },
        },
      })
  }
  const old = {
    ...history.entities[1],
    id: 'legacy-cloud-synthetic@example.invalid-2024-02-27',
    date: '2024-02-28',
    originalDate: '2024-02-27',
    origin: 'v2-cloud-utc:synthetic@example.invalid',
  } as Entity
  for (const e of [
    old,
    { ...entry, id: 'foreign', profile: 'user:test' as const },
    { ...entry, id: 'deleted', deleted: true },
    history.entities[2] as Entity,
  ])
    await tx.objectStore('entities').put(e)
  await tx.done
  const csv = await target.exportCsv(owner)
  expect(csv).toMatchObject({ count: 222, first: '2024-02-28', last: entry.date })
  const python =
    'import sys,csv,io,json; data=sys.stdin.buffer.read().decode("utf-8-sig"); print(json.dumps(list(csv.DictReader(io.StringIO(data,newline="")))))'
  const rows = JSON.parse(
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', python], {
      input: csv.contents,
      encoding: 'utf8',
    }),
  ) as Record<string, string>[]
  expect(rows).toHaveLength(222)
  for (const [i, text] of inputNames.entries()) {
    const r = rows.find((row) => row['记录 ID'] === 'csv-' + String(i).padStart(3, '0'))!
    const literal = i === inputNames.length - 1 ? text : "'" + text
    expect(r['饮品历史名称']).toBe(literal)
    expect(r['杯型历史名称']).toBe(literal)
    expect(r['容量 mL']).toBe('220')
  }
  expect(csv.contents).not.toContain('synthetic@example.invalid')
  expect(
    rows.find((r) => r['记录 ID'] === 'sha256-' + createHash('sha256').update(old.id).digest('hex')),
  ).toMatchObject({
    '旧汇总原始 UTC 日期': '2024-02-27',
    记录类型: '旧 UTC 日汇总',
    '发生时间 UTC': '',
    保存时区: '',
    饮品历史名称: '',
    来源: 'v2-cloud-utc',
  })
  expect(rows.find((r) => r['记录 ID'] === id)?.['保存时区']).toBe('Asia/Kathmandu')
  expect((await target.exportCsv(owner, { start: '2024-02-28', end: '2024-02-28' })).count).toBe(1)
  await expect(target.exportCsv(owner, { start: '2024-02-30', end: '2024-03-01' })).rejects.toThrow('日期')
})
