import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import history from '../../contracts/v3-history.json' with { type: 'json' }
import type { LocalBackup } from '../../src/core/drink-contract'

const viewport = { width: 360, height: 800 }
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function settings(p: Page) {
  await button(p, '设置').click()
  await expect(p.getByRole('region', { name: '备份中心' })).toBeVisible()
}
async function pick(p: Page, file: string) {
  const opening = p.waitForEvent('filechooser')
  await button(p, '导入 JSON 备份').click()
  await (await opening).setFiles(file)
}
async function download(p: Page, action: string, file: string) {
  const pending = p.waitForEvent('download')
  await button(p, action).click()
  const d = await pending
  await d.saveAs(file)
  expect(await d.failure()).toBeNull()
  const bytes = await readFile(file)
  return {
    bytes,
    name: d.suggestedFilename(),
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
}
const facts = (b: LocalBackup) => ({ ...b, exportedAt: undefined, sha256: undefined })
const infoFile = (i: TestInfo, name: string) => i.outputPath(name)
async function offlineReady(p: Page) {
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
      )
  })
}

test('saves JSON outside the app, restores a blank guest from that file, checks all facts after an offline cold start and saves CSV', async ({
  page,
  baseURL,
  browser,
}, info) => {
  test.setTimeout(90000)
  await page.goto('./')
  await button(page, '管理杯子').click()
  await button(page, '编辑杯子 小玻璃杯').click()
  await page.getByLabel('杯子名称').fill('合成量杯')
  await button(page, '保存杯子').click()
  await expect(button(page, '编辑杯子 合成量杯')).toBeVisible()
  await button(page, '关闭对话框').click()
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await button(page, '查看历史 →').click()
  await button(page, '删除 250 毫升记录').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /确认删除/ })
    .click()
  await button(page, '恢复为新记录').click()
  await expect(page.locator('.record-list li')).toHaveCount(1)
  await settings(page)
  const old = infoFile(info, 'synthetic-v3.json')
  await writeFile(old, JSON.stringify(history))
  await pick(page, old)
  await expect(page.getByRole('dialog')).toContainText('v3 结构校验通过')
  await button(page, '确认导入').click()
  await expect(page.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
  const outside = infoFile(info, 'source-v4.json')
  const source = await download(page, '导出 JSON 备份', outside)
  await expect(page.locator('.backup-center [role=status]')).toContainText('已发起下载')
  const sourceFile: LocalBackup = JSON.parse(source.bytes.toString())
  expect(sourceFile.entities).toEqual(expect.arrayContaining(history.entities))
  expect(sourceFile.restorations).toHaveLength(1)
  const profile = await mkdtemp(path.join(os.tmpdir(), 'water-core08-synthetic-'))
  let ctx = await chromium.launchPersistentContext(profile, { viewport, timezoneId: 'UTC' })
  try {
    let target = await ctx.newPage()
    await target.goto(baseURL!)
    await expect(target.locator('.water-total strong')).toHaveText('0')
    await offlineReady(target)
    await ctx.setOffline(true)
    await settings(target)
    expect(await target.getByText('暂无导入恢复点').count()).toBe(1)
    await target.addStyleTag({ content: 'html{font-size:200% !important}' })
    await pick(target, outside)
    await expect(target.getByRole('dialog')).toContainText('SHA-256 完整性校验通过')
    await expect(target.getByRole('dialog')).toContainText('还原初始杯型 1')
    await expect(target.getByLabel('冲突策略')).toBeFocused()
    await target.getByText('查看差异（显示 1 / 1）').click()
    await expect(target.getByRole('dialog')).toContainText('合成量杯')
    await target.getByText('查看差异（显示 1 / 1）').click()
    expect(
      await target.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('dialog')!.scrollWidth <= document.querySelector('dialog')!.clientWidth,
      ),
    ).toBe(true)
    await target.getByRole('dialog').screenshot({ path: infoFile(info, 'core08-preview-200.png') })
    await target.keyboard.press('Escape')
    await expect(button(target, '导入 JSON 备份')).toBeFocused()
    await expect(target.getByText('暂无导入恢复点')).toBeVisible()
    await pick(target, outside)
    await button(target, '确认导入').press('Enter')
    await expect(target.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
    await ctx.close()
    ctx = await chromium.launchPersistentContext(profile, {
      viewport,
      offline: true,
      timezoneId: 'Asia/Kathmandu',
    })
    target = await ctx.newPage()
    await target.goto(baseURL!)
    await expect(target.getByText('离线 · 本地记录')).toBeVisible()
    await settings(target)
    const reread = await download(target, '导出 JSON 备份', infoFile(info, 'cold-v4.json'))
    expect(facts(JSON.parse(reread.bytes.toString()))).toEqual(facts(sourceFile))
    await button(target, '预览 CSV 导出').click()
    await expect(target.getByRole('dialog')).toContainText('共 2 笔')
    const csv = await download(target, '保存 CSV 文件', infoFile(info, 'analysis.csv'))
    expect(csv.bytes.toString()).toContain('旧 UTC 日汇总')
    expect(csv.bytes.toString()).toContain('日常马克杯')
    await button(target, '预览撤回导入').click()
    await target.getByRole('dialog').screenshot({ path: infoFile(info, 'core08-restore.png') })
    await button(target, '确认撤回本次导入').click()
    await expect(target.locator('.backup-center [role=status]')).toHaveText('已撤回本次导入')
    await writeFile(
      infoFile(info, 'core08-files.json'),
      JSON.stringify(
        {
          synthetic: true,
          browser: browser.version(),
          viewport,
          offlineColdStart: true,
          files: [source, reread, csv].map(({ name, size, sha256 }) => ({ name, size, sha256 })),
          entities: sourceFile.entities.length,
          details: sourceFile.details.length,
          cups: sourceFile.cups.length,
          links: sourceFile.restorations!.length,
          goals: sourceFile.entities.filter((e) => e.kind === 'goal').length,
          tombstones: sourceFile.entities.filter((e) => e.deleted).length,
          csvRows: 2,
        },
        null,
        2,
      ),
    )
  } finally {
    await ctx.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('times a physical 512-row import, rejects oversize files before reading, offers a new preview after a concurrent insert', async ({
  page,
  context,
  browser,
}, info) => {
  test.setTimeout(90000)
  await page.goto('./')
  await settings(page)
  const seed = infoFile(info, '512.json')
  const entities = Array.from({ length: 512 }, (_, i) => ({
    ...history.entities[0],
    deleted: false,
    id: 'synthetic-' + i,
  }))
  const raw = JSON.stringify({ ...history, entities })
  await writeFile(seed, raw)
  const now = () => performance.now()
  let t = now()
  await pick(page, seed)
  await expect(page.getByRole('dialog')).toContainText('新增候选 512')
  const previewMs = Math.round(now() - t)
  const other = await context.newPage()
  await other.goto('./')
  await settings(other)
  const subset = infoFile(info, 'one.json')
  await writeFile(subset, JSON.stringify({ ...history, entities: [entities[0]] }))
  await pick(other, subset)
  await button(other, '确认导入').click()
  await expect(other.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
  await button(page, '确认导入').click()
  await expect(page.getByRole('alert')).toContainText('重新预览')
  await button(page, '重新预览').click()
  await expect(page.getByRole('dialog')).toContainText('新增候选 511')
  t = now()
  await button(page, '确认导入').click()
  await expect(page.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
  const commitMs = Math.round(now() - t)
  t = now()
  await button(page, '预览 CSV 导出').click()
  await expect(page.getByRole('dialog')).toContainText('共 512 笔')
  const csvPreviewMs = Math.round(now() - t)
  const csv = await download(page, '保存 CSV 文件', infoFile(info, '512.csv'))
  expect(csv.bytes.toString().trimEnd().split('\r\n')).toHaveLength(513)
  const oversized = infoFile(info, 'oversized.json')
  // Sparse synthetic file on disk. A successful parse, preview or write would fail these checks.
  const { open } = await import('node:fs/promises')
  const fd = await open(oversized, 'wx')
  try {
    await fd.truncate(32 * 1024 * 1024 + 1)
  } finally {
    await fd.close()
  }
  await page.evaluate(() => {
    const read = File.prototype.text
    File.prototype.text = function () {
      if (this.size > 32 * 1024 * 1024) throw new Error('超限文件被错误地读取')
      return read.call(this)
    }
  })
  await pick(page, oversized)
  await expect(page.getByRole('alert')).toHaveText('备份超过 32 MiB')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await pick(page, subset)
  await expect(page.getByRole('dialog')).toContainText('相同 1')
  await button(page, '取消').click()
  await writeFile(
    infoFile(info, 'core08-timings.json'),
    JSON.stringify(
      {
        synthetic: true,
        browser: browser.version(),
        os: os.platform(),
        cpu: os.cpus()[0].model,
        rows: 512,
        jsonBytes: Buffer.byteLength(raw),
        previewMs,
        commit511Ms: commitMs,
        csvPreviewMs,
        csvBytes: csv.size,
        csvSha256: csv.sha256,
        oversizeRejected: 32 * 1024 * 1024 + 1,
      },
      null,
      2,
    ),
  )
})

test('refuses 20001 active CSV rows and returns to a usable date range without truncation', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  await page.goto('./')
  await settings(page)
  await page.evaluate(async () => {
    const open = indexedDB.open('health-water-v3')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      for (let first = 0; first < 20001; first += 1000) {
        const tx = db.transaction('entities', 'readwrite')
        const done = new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error)
        })
        for (let i = first; i < Math.min(first + 1000, 20001); i++) {
          const occurredAt = Date.UTC(2024, 0, i === 20000 ? 2 : 1, 12)
          tx.objectStore('entities').add({
            id: 'cap-' + i,
            kind: 'entry',
            profile: 'guest',
            source: 'manual',
            amountMl: 1,
            timeZone: 'UTC',
            date: new Date(occurredAt).toISOString().slice(0, 10),
            occurredAt,
            deleted: false,
            version: 1,
            updatedAt: occurredAt,
          })
        }
        await done
      }
    } finally {
      db.close()
    }
  })
  const at = performance.now()
  await button(page, '预览 CSV 导出').click()
  await expect(page.getByRole('alert')).toHaveText('CSV 超过 20000 条，请缩小日期范围', { timeout: 30000 })
  const refusalMs = Math.round(performance.now() - at)
  await page.getByLabel('导出范围').selectOption('range')
  await page.getByLabel('起始日期').fill('2024-01-02')
  await page.getByLabel('截止日期').fill('2024-01-02')
  await button(page, '预览 CSV 导出').click()
  await expect(page.getByRole('dialog')).toContainText('共 1 笔')
  const file = await download(page, '保存 CSV 文件', infoFile(info, 'narrowed.csv'))
  expect(file.bytes.toString()).toContain('cap-20000')
  await writeFile(
    infoFile(info, 'core08-limit.json'),
    JSON.stringify({ seed: 20001, limit: 20000, refusalMs, narrowed: 1 }),
  )
})
