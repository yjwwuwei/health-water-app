import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

for (const size of [10000, 100000]) {
  test(
    'bounded history and shortcut with ' + size + ' synthetic records',
    async ({ page, browser }, info) => {
      test.setTimeout(180000)
      await page.goto('./')
      await expect(page.getByRole('button', { name: '查看历史 →' })).toBeVisible()
      await page.evaluate(async (size) => {
        const open = indexedDB.open('health-water-v3')
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          open.onsuccess = () => resolve(open.result)
          open.onerror = () => reject(open.error)
        })
        const daily = size / 1000
        try {
          for (let first = 0; first < size; first += 2000) {
            const tx = db.transaction(['entities', 'days'], 'readwrite')
            const end = new Promise<void>((resolve, reject) => {
              tx.oncomplete = () => resolve()
              tx.onabort = () => reject(tx.error)
            })
            for (let i = first; i < Math.min(size, first + 2000); i++) {
              const time = Date.UTC(2021, 0, 1 + Math.floor(i / daily), 12) + (i % daily) * 1000
              const date = new Date(time).toISOString().slice(0, 10)
              tx.objectStore('entities').put({
                id: 'synthetic-' + i,
                kind: 'entry',
                profile: 'guest',
                source: 'manual',
                amountMl: 10,
                timeZone: 'UTC',
                occurredAt: time,
                date,
                deleted: false,
                version: 1,
                updatedAt: time,
              })
              if (i % daily === 0)
                tx.objectStore('days').put({
                  key: 'guest|' + date,
                  profile: 'guest',
                  date,
                  totalMl: daily * 10,
                  entryTotalMl: daily * 10,
                  entryCount: daily,
                  goalMl: null,
                })
            }
            await end
          }
        } finally {
          db.close()
        }
      }, size)
      const times = {
        startup: [] as number[],
        monthFirstPage: [] as number[],
        filter: [] as number[],
        quickRecord: [] as number[],
      }
      const now = () => page.evaluate(() => performance.now())
      for (let i = 0; i < 5; i++) {
        await page.reload()
        await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
        times.startup.push(Math.round(await now()))
        await page.getByRole('button', { name: '查看历史 →' }).click()
        await page.getByLabel('查看日期').fill('2022-07-01')
        const started = await now()
        await page.getByLabel('查询范围').selectOption('month')
        await expect(page.locator('.query-summary')).toContainText('已加载部分 · 匹配 200 笔')
        times.monthFirstPage.push(Math.round((await now()) - started))
        const text = page.getByLabel('搜索历史名称')
        for (const needle of ['饮品未知', 'no match']) {
          const t = await now()
          await text.fill(needle)
          await expect(page.locator('.query-summary')).toContainText(
            '匹配 ' + (needle === 'no match' ? 0 : 200) + ' 笔',
          )
          times.filter.push(Math.round((await now()) - t))
        }
        await page.getByRole('button', { name: '重置筛选' }).click()
        if (i === 0) {
          const next = page.getByRole('button', { name: '继续加载此范围' })
          const total = (31 * size) / 1000
          for (let loaded = 200; loaded < total; loaded += 200) {
            await next.click()
            await expect(page.locator('.query-summary')).toContainText(
              '匹配 ' + Math.min(loaded + 200, total) + ' 笔',
            )
          }
          await expect(page.locator('.query-summary')).toContainText(
            '完整范围 · 匹配 ' + total + ' 笔 · 筛选小计 ' + total * 10 + ' mL',
          )
        } else await page.getByRole('button', { name: '继续加载此范围' }).click()
        const t = await now()
        await page.getByRole('navigation').getByRole('button', { name: '今天' }).click()
        await page.getByRole('button', { name: /^\+ 100 mL，小玻璃杯/ }).click()
        await expect(page.locator('.water-total strong')).toHaveText(String((i + 1) * 100))
        times.quickRecord.push(Math.round((await now()) - t))
      }
      const resources = await page.evaluate(async () => ({
        storageBytes: (await navigator.storage.estimate()).usage,
        heapBytes: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize,
        logicalProcessors: navigator.hardwareConcurrency,
      }))
      const p95 = Object.fromEntries(
        Object.entries(times).map(([name, values]) => [
          name,
          [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1],
        ]),
      )
      await writeFile(
        info.outputPath('core06-perf-' + size + '.json'),
        JSON.stringify(
          {
            size,
            chromium: browser.version(),
            rowsPerDay: size / 1000,
            completeMonthRows: (31 * size) / 1000,
            unit: 'ms',
            times,
            p95,
            resources,
          },
          null,
          2,
        ),
      )
    },
  )
}
