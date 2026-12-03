import { expect, test } from '@playwright/test'
import { button, stored } from './core10-fixture'

test.use({ viewport: { width: 360, height: 800 } })
test('slow successful open offers keyboard actions and returns to the original ledger', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    const list = indexedDB.databases.bind(indexedDB)
    indexedDB.databases = async () => {
      await new Promise((resolve) => window.addEventListener('test-allow-migration', resolve, { once: true }))
      return list()
    }
  })
  await page.goto('./')
  await page.addStyleTag({ content: 'html{font-size:200% !important}' })
  const early = page.locator('[data-boot-stage=migration]')
  await expect(early).toBeVisible()
  await expect(button(page, '重试读取')).toHaveCount(0)
  await expect(button(page, '停止等待')).toBeVisible({ timeout: 6000 })
  await page.keyboard.press('Tab')
  await expect(button(page, '重试读取')).toBeFocused()
  await page.getByText('查看启动诊断').focus()
  await page.keyboard.press('Enter')
  await expect(early).toContainText('migration')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('core10-slow-360-200.png'), fullPage: true })
  await page.evaluate(() => window.dispatchEvent(new Event('test-allow-migration')))
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
  const trace = JSON.parse((await page.locator('.app-shell').getAttribute('data-boot-trace'))!)
  expect(trace.map((r: { stage: string }) => r.stage)).toEqual([
    'shell',
    'open',
    'upgrade',
    'identity',
    'migration',
    'binding',
    'firstRead',
    'ready',
  ])
  for (const r of trace) {
    expect(Object.keys(r).sort()).toEqual(['ms', 'stage'])
    expect(r.ms).toBeGreaterThanOrEqual(0)
  }
})
test('stops permanently pending opens, retires two late connections and retains the current binding', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 100 mL，/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('100')
  const before = await stored(page)
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open,
      close = IDBDatabase.prototype.close
    const held = new Set<IDBDatabase>()
    IDBDatabase.prototype.close = function () {
      if (held.delete(this))
        document.documentElement.dataset.closed = String(
          Number(document.documentElement.dataset.closed ?? 0) + 1,
        )
      return close.call(this)
    }
    let calls = 0
    IDBFactory.prototype.open = function (name, version) {
      const req = version === undefined ? open.call(this, name) : open.call(this, name, version)
      if (name === 'health-water-v3' && ++calls <= 2) {
        req.addEventListener(
          'success',
          (event) => {
            event.stopImmediatePropagation()
            held.add(req.result)
            // Exercise idb's actual blocked callback while the successful native request is held.
            req.dispatchEvent(new IDBVersionChangeEvent('blocked'))
            window.addEventListener('test-release-old', () => req.dispatchEvent(new Event('success')), {
              once: true,
            })
          },
          { capture: true, once: true },
        )
      }
      return req
    }
  })
  await page.reload()
  await expect(page.getByText(/请先保存并关闭/)).toBeVisible()
  await button(page, '重试读取').click()
  await expect(page.locator('[data-boot-generation="2"]')).toHaveAttribute('data-boot-stage', 'blocked')
  await button(page, '停止等待').click()
  await expect(page.getByRole('status')).toContainText('已停止')
  await expect(page.locator('.daily-overview')).toHaveCount(0)
  await button(page, '重试读取').click()
  await expect(page.locator('.app-shell')).toHaveAttribute('data-boot-generation', '3')
  await page.evaluate(() => window.dispatchEvent(new Event('test-release-old')))
  await expect(page.locator('html')).toHaveAttribute('data-closed', '2')
  expect(await stored(page)).toEqual(before)
  await expect(page.locator('.water-total strong')).toHaveText('100')
})
test('an unreadable database offers a safe retry and no empty download', async ({ page }, info) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, version) {
      if (name === 'health-water-v3') {
        IDBFactory.prototype.open = open
        throw new DOMException('storage', 'NotReadableError')
      }
      return version === undefined ? open.call(this, name) : open.call(this, name, version)
    }
  })
  await page.goto('./')
  await page.addStyleTag({ content: 'html {font-size:200% !important}' })
  await expect(page.getByRole('alert')).toContainText('无法读取')
  await expect(page.getByRole('button', { name: /导出/ })).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(button(page, '重试读取')).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('core10-error-360-200.png'), fullPage: true })
  await page.keyboard.press('Enter')
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
})
test('a real versionchange closes the old writer and the version error keeps existing data', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 100 mL，/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('100')
  const before = await stored(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const up = indexedDB.open('health-water-v3', 2)
        up.onsuccess = () => {
          up.result.close()
          resolve()
        }
        up.onerror = () => reject(up.error)
      }),
  )
  await expect(page.getByRole('alert')).toContainText('版本')
  await button(page, '重试读取').click()
  await expect(page.locator('[data-boot-generation="2"]')).toHaveAttribute('data-boot-problem', 'version')
  expect(await stored(page)).toEqual(before)
})
test('optional read failures leave the ledger ready and usable', async ({ page }) => {
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === 'meta' && key === 'poseEnabled') throw new DOMException('optional', 'UnknownError')
      return get.call(this, key)
    }
  })
  await page.goto('./')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-optional', 'degraded')
  await page.getByRole('button', { name: /^\+ 100 mL，/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('100')
})
