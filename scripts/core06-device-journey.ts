import { expect, type Page } from '@playwright/test'
import type { DrinkEntry } from '../src/core/types'

async function activeEntries(page: Page) {
  return page.evaluate(async () => {
    const req = indexedDB.open('health-water-v3')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      const result = db
        .transaction('entities')
        .objectStore('entities')
        .index('profile-kind')
        .getAll(['guest', 'entry'])
      return await new Promise<DrinkEntry[]>((resolve, reject) => {
        result.onsuccess = () => resolve(result.result.filter((e) => !e.deleted))
        result.onerror = () => reject(result.error)
      })
    } finally {
      db.close()
    }
  })
}

// Run the same UI actions against the production PWA and the installed, offline WebView.
export async function historyDeviceJourney(
  page: Page,
  restart: () => Promise<Page>,
  capture: (stage: string, page: Page) => Promise<void>,
) {
  await page.getByRole('navigation').getByRole('button', { name: '今天' }).click()
  const before = new Set((await activeEntries(page)).map((e) => e.id))
  await page.getByRole('button', { name: /^\+ 100 mL，小玻璃杯/ }).click()
  await expect.poll(async () => (await activeEntries(page)).length).toBe(before.size + 1)
  const original = (await activeEntries(page)).find((e) => !before.has(e.id))!
  expect(original.amountMl).toBe(100)
  const previous = new Date(original.date + 'T12:00:00Z')
  previous.setUTCDate(previous.getUTCDate() - 1)
  const yesterday = previous.toISOString().slice(0, 10)
  const relevant = async (p: Page) => {
    const e = (await activeEntries(p)).find((row) => row.id === original.id)
    return e && { id: e.id, amountMl: e.amountMl, date: e.date, version: e.version }
  }
  const checkpoints: { id: string; amountMl: number; date: string; version: number }[] = []
  async function verify(date: string, version: number) {
    const expected = { id: original.id, amountMl: 100, date, version }
    let observed: Awaited<ReturnType<typeof relevant>>
    await expect
      .poll(async () => {
        observed = await relevant(page)
        return observed
      })
      .toEqual(expected)
    checkpoints.push(observed!)
  }
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await page.getByLabel('查询范围').selectOption('month')
  await page.getByLabel('筛选饮品').selectOption('water')
  await page.getByLabel('筛选来源').selectOption('manual')
  await page.getByLabel('搜索历史名称').fill('小玻璃杯')
  await expect(page.locator('.query-summary')).toContainText('匹配 1 笔 · 筛选小计 100 mL')
  await capture('history', page)
  const editor = page.getByRole('button', { name: '编辑 100 毫升记录' })
  await editor.click()
  const time = page.getByLabel(/饮水时间/)
  const originalTime = await time.inputValue()
  await time.fill(yesterday + originalTime.slice(10))
  await page.getByRole('button', { name: '预览跨日修改' }).click()
  const impact = page.locator('.history-preview')
  await expect(impact).toContainText(original.date)
  await expect(impact).toContainText(yesterday)
  await expect(impact).toContainText(original.timeZone)
  await expect(impact).toContainText('-100 mL')
  await expect(impact).toContainText('+100 mL')
  await expect(page.getByRole('heading', { name: '逐笔变化' })).toBeFocused()
  await verify(original.date, 1)
  await capture('cross-day', page)
  await page.getByRole('button', { name: '确认保存' }).click()
  await verify(yesterday, 2)
  await page.getByRole('button', { name: '撤销本次编辑' }).click()
  await verify(original.date, 3)
  await page.getByLabel('查询范围').selectOption('day')
  await page.getByRole('checkbox', { name: new RegExp(original.date + ' 100 毫升') }).check()
  await page.getByRole('button', { name: '批量日期纠错（1）' }).click()
  await page.getByRole('button', { name: '查看影响' }).click()
  await expect(page.locator('.history-preview')).toContainText(yesterday)
  await page.getByRole('button', { name: '确认纠错' }).click()
  await verify(yesterday, 4)
  page = await restart()
  await expect(page.getByText('离线 · 本地记录')).toBeVisible()
  await verify(yesterday, 4)
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await page.getByLabel('查看日期').fill(yesterday)
  await expect(page.getByRole('checkbox', { name: new RegExp(yesterday + ' 100 毫升') })).toBeVisible()
  await page.getByText(/本机纠错快照（1）/).click()
  await page.getByRole('button', { name: '预览恢复' }).click()
  await page.getByRole('button', { name: '查看影响' }).click()
  await expect(page.locator('.history-preview')).toContainText(original.date)
  await capture('restore', page)
  await page.getByRole('button', { name: '确认恢复' }).click()
  await verify(original.date, 5)
  await page.getByRole('button', { name: '回到今天' }).click()
  await page.getByLabel('查看日期').fill(original.date)
  await expect(page.getByRole('checkbox', { name: new RegExp(original.date + ' 100 毫升') })).toBeVisible()
  return {
    synthetic: true,
    sourceTimeZone: original.timeZone,
    restartTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    checkpoints,
  }
}
