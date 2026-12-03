import { writeFile } from 'node:fs/promises'
import { outside, stored, injectReceiptFault } from './core10-fixture'
import { chromium, expect, test } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

test('installs an empty guest app, records twice offline, undoes just one and cold-starts offline', async ({
  baseURL,
}, info) => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'water-playwright-'))
  let context = await chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 } })
  try {
    let page = await context.newPage()
    await page.goto(baseURL!)
    await expect(page.getByRole('button', { name: '设置我的计划 →' })).toBeVisible()
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller)
        await new Promise<void>((r) =>
          navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true }),
        )
    })
    await context.setOffline(true)
    const cup = page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ })
    await cup.dblclick({ delay: 20 })
    await expect(page.locator('.water-total strong')).toHaveText('500')
    await expect(page.locator('.timeline li')).toHaveCount(2)
    await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
    await expect(page.locator('.water-total strong')).toHaveText('250')
    const beforeRestart = await stored(page)
    const original = await page.locator('.timeline li').innerText()
    await page.screenshot({ path: info.outputPath('today-offline.png'), fullPage: true })
    await page.getByRole('button', { name: '查看历史 →' }).click()
    await expect(page.locator('.record-list li')).toHaveCount(1)
    await expect(page.locator('.record-detail')).toContainText('日常马克杯 · 白水')
    await context.close()
    context = await chromium.launchPersistentContext(profile, {
      offline: true,
      viewport: { width: 390, height: 844 },
    })
    page = await context.newPage()
    await page.goto(baseURL!)
    await expect(page.getByText('离线 · 本地记录')).toBeVisible()
    await expect(page.locator('.timeline li')).toHaveText(original.replace(/\s+/g, ' '), {
      useInnerText: true,
    })
    await expect(page.locator('.water-total strong')).toHaveText('250')
    await page.getByRole('button', { name: /^\+ 100 mL，小玻璃杯/ }).click()
    await expect(page.locator('.water-total strong')).toHaveText('350')
    await page.getByRole('button', { name: '查看历史 →' }).click()
    await expect(page.locator('.record-list li')).toHaveCount(2)
    await page.screenshot({ path: info.outputPath('history-after-restart.png'), fullPage: true })
    await page.getByRole('button', { name: '设置', exact: true }).click()
    const availability = page.getByRole('region', { name: '离线与恢复' })
    await expect(availability).toContainText('当前离线')
    await expect(availability).toContainText('离线核心资源已确认')
    const result = await outside(page, info.outputPath('core10-web-offline.json'))
    const current = await stored(page)
    expect(result.data.entities).toEqual(expect.arrayContaining(current))
    expect(result.data.entities).toHaveLength(current.length)
    expect(current).toEqual(expect.arrayContaining(beforeRestart))
    expect(current.filter((e) => e.deleted)).toHaveLength(1)
    await writeFile(
      info.outputPath('core10-web-file.json'),
      JSON.stringify({
        synthetic: true,
        bytes: result.size,
        sha256: result.sha256,
        entities: current.length,
        version: result.data.version,
        matched: ['id', 'amountMl', 'date', 'version', 'deleted'],
      }) + '\n',
    )
  } finally {
    await context.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
})
test('keeps the visible draft on quota failure and saves once after retry', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: '＋ 自定义记录' }).click()
  await page.getByLabel('饮水量（ml）').fill('319')
  await page.getByRole('combobox', { name: '饮品', exact: true }).selectOption('tea')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'meta' && String(value.key).startsWith('receipt:')) {
        IDBObjectStore.prototype.put = put
        throw new DOMException('空间不足，请重试', 'QuotaExceededError')
      }
      return key === undefined ? put.call(this, value) : put.call(this, value, key)
    }
  })
  await page.getByRole('button', { name: '确认保存' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('空间不足')
  await expect(page.getByLabel('饮水量（ml）')).toHaveValue('319')
  await expect(page.locator('.water-total strong')).toHaveText('0')
  await page.getByRole('button', { name: '确认保存' }).click()
  await expect(page.locator('.timeline li')).toHaveCount(1)
  await expect(page.locator('.water-total strong')).toHaveText('319')
  await expect(page.locator('.timeline li')).toContainText('茶')
})
for (const fault of ['abort', 'lost-ack'] as const) {
  test('retains the original command across views and a ' + fault + ' receipt', async ({ page }) => {
    await page.goto('./')
    await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
    await injectReceiptFault(page, fault)
    await page.getByRole('button', { name: /^\+ 100 mL，/ }).click()
    await expect(page.locator('.write-failure')).toContainText('保存未确认')
    expect((await stored(page)).filter((e) => e.kind === 'entry')).toHaveLength(fault === 'abort' ? 0 : 1)
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await expect(page.getByRole('region', { name: '离线与恢复' })).toContainText('写入未确认')
    await page.getByRole('button', { name: '重试这笔记录' }).click()
    await expect(page.locator('.write-failure')).toHaveCount(0)
    const rows = await stored(page)
    expect(rows.filter((e) => e.kind === 'entry')).toHaveLength(1)
    expect(rows.find((e) => e.kind === 'entry')).toMatchObject({ amountMl: 100, version: 1, deleted: false })
  })
}
