import { chromium, expect, test } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { historyDeviceJourney } from '../../scripts/core06-device-journey'

declare global {
  interface Window {
    historyReadProbe?: { count: number; restore(): void }
  }
}

test('offline production history search, cross-day edit, undo, shift and cold snapshot restore', async ({
  baseURL,
}, info) => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'water-core06-browser-'))
  const viewport = { width: 360, height: 800 }
  let context = await chromium.launchPersistentContext(profile, { viewport, timezoneId: 'UTC' })
  try {
    const page = await context.newPage()
    await page.goto(baseURL!)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller)
        await new Promise<void>((done) =>
          navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true }),
        )
    })
    await context.setOffline(true)
    const facts = await historyDeviceJourney(
      page,
      async () => {
        await context.close()
        context = await chromium.launchPersistentContext(profile, {
          viewport,
          offline: true,
          timezoneId: 'Asia/Kathmandu',
        })
        const cold = await context.newPage()
        await cold.goto(baseURL!)
        return cold
      },
      async (stage, current) => {
        if (stage === 'history') await current.locator('.history-filters').scrollIntoViewIfNeeded()
        await current.screenshot({ path: info.outputPath('core06-' + stage + '.png') })
      },
    )
    await writeFile(info.outputPath('core06-browser.json'), JSON.stringify(facts, null, 2))
  } finally {
    await context.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('visible failure and retry, empty versus filtered, accessible 200% keyboard preview and selection reset', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 100 mL，小玻璃杯/ }).click()
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('350')
  await page.evaluate(() => {
    const open = IDBIndex.prototype.openCursor
    IDBIndex.prototype.openCursor = function (...args) {
      if (this.name === 'profile-date' && this.objectStore.name === 'entities') {
        IDBIndex.prototype.openCursor = open
        throw new DOMException('合成索引读取失败', 'UnknownError')
      }
      return open.apply(this, args)
    }
  })
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await expect(page.getByRole('alert')).toContainText('历史加载失败')
  await expect(page.getByText('这一天还没有记录')).toHaveCount(0)
  await page.getByRole('button', { name: '重试查询' }).click()
  await expect(page.locator('.query-summary')).toContainText('匹配 2 笔 · 筛选小计 350 mL')
  // Once a page has loaded, typing, combining conditions and resetting must not touch IndexedDB.
  await page.evaluate(() => {
    const tx = IDBDatabase.prototype.transaction
    const probe = {
      count: 0,
      restore: () => {
        IDBDatabase.prototype.transaction = tx
      },
    }
    window.historyReadProbe = probe
    IDBDatabase.prototype.transaction = function (...args) {
      probe.count++
      return tx.apply(this, args)
    }
  })
  await page.getByLabel('搜索历史名称').fill('日常马克杯')
  await page.getByLabel('筛选来源').selectOption('manual')
  await expect(page.locator('.query-summary')).toContainText('匹配 1 笔 · 筛选小计 250 mL')
  await expect(page.getByText(/合计 350 ml/)).toBeVisible()
  await page
    .locator('section.card')
    .filter({ has: page.locator('.history-search') })
    .screenshot({ path: info.outputPath('core06-matches.png') })
  await page.getByRole('button', { name: '重置筛选' }).click()
  const reads = await page.evaluate(() => {
    const probe = window.historyReadProbe!
    probe.restore()
    delete window.historyReadProbe
    return probe.count
  })
  expect(reads).toBe(0)
  const box = page.getByRole('checkbox', { name: /100 毫升记录/ })
  await box.check()
  await page.getByLabel('搜索历史名称').fill('.*')
  await expect(page.getByText('没有匹配项', { exact: true })).toBeVisible()
  await expect(page.getByText(/合计 350 ml/)).toBeVisible()
  await expect(page.getByRole('button', { name: '批量日期纠错（0）' })).toBeDisabled()
  await page.getByRole('button', { name: '重置筛选' }).click()
  await box.check()
  const date = page.getByLabel('查看日期'),
    today = await date.inputValue()
  await date.fill('2020-01-01')
  await expect(page.getByText('这一天还没有记录')).toBeVisible()
  await expect(page.getByRole('button', { name: '批量日期纠错（0）' })).toBeDisabled()
  await page.getByRole('button', { name: '回到今天' }).click()
  await expect(date).toHaveValue(today)
  await page.addStyleTag({ content: 'html {font-size:200% !important}' })
  await box.focus()
  await page.keyboard.press('Space')
  const launch = page.getByRole('button', { name: '批量日期纠错（1）' })
  await launch.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('平移天数')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '逐笔变化' })).toBeFocused()
  await expect(page.getByRole('button', { name: '确认纠错' })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: info.outputPath('core06-200pct.png') })
  await page.keyboard.press('Escape')
  await expect(launch).toBeFocused()
  await launch.click()
  await page.getByRole('button', { name: '查看影响' }).click()
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === 'backups' && String(value.id).startsWith('history-shift:')) {
        IDBObjectStore.prototype.add = add
        throw new DOMException('合成空间不足', 'QuotaExceededError')
      }
      return key === undefined ? add.call(this, value) : add.call(this, value, key)
    }
  })
  await page.getByRole('button', { name: '确认纠错' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('空间不足')
  await expect(page.getByRole('dialog').locator('.history-preview')).toContainText('-100 mL')
  await page.getByRole('button', { name: '确认纠错' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/合计 250 ml/)).toBeVisible()
  await expect(page.getByText('本机纠错快照（1）')).toBeVisible()
})
