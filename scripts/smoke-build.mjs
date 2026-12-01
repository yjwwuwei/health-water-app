import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { chromium } from 'playwright'
import { preview } from 'vite'

const mode = process.argv[2] ?? 'web'
const native = mode.startsWith('native')
const server = await preview({ mode, preview: { host: '127.0.0.1', port: 0, strictPort: true, open: false } })
let browser
try {
  const { port } = server.httpServer.address()
  const origin = 'http://127.0.0.1:' + port
  browser = await chromium.launch()
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const external = []
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      external.push(url.hostname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(origin + (native ? '/' : '/health-water-app/'))
  await page
    .getByRole('button', { name: /\+ 250 ml/i })
    .first()
    .click()
  await page.waitForFunction(() => document.querySelector('.water-total strong')?.textContent === '250')
  await page.reload()
  await page.waitForFunction(() => document.querySelector('.water-total strong')?.textContent === '250')
  if (!mode.includes('cloud')) assert.deepEqual(external, [])
  if (mode.includes('vnext')) {
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByLabel('目标（ml）').fill('900')
    await page.getByRole('button', { name: '预览计划', exact: true }).click()
    await page.getByRole('button', { name: '确认保存计划' }).click()
    await expect(page.getByRole('region', { name: '我的计划' })).toContainText('白水目标 900 mL')
  } else {
    const fixture = JSON.parse(
      await readFile(new URL('../tests/fixtures/core07/v5-plans.json', import.meta.url), 'utf8'),
    )
    await page.evaluate(
      (journal) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('health-water-v3')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const db = open.result,
              tx = db.transaction('meta', 'readwrite')
            tx.objectStore('meta').put({ key: 'goal-plans:v1:guest', value: journal })
            tx.oncomplete = () => {
              db.close()
              resolve(true)
            }
            tx.onabort = () => reject(tx.error)
          }
        }),
      fixture.planRevisions,
    )
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('v5')
    await expect(page.getByRole('button', { name: /\+ 250 ml/i })).toHaveCount(0)
  }
  console.log(
    JSON.stringify({
      mode,
      browser: browser.version(),
      smoke: 'record + reload',
      planGuard: mode.includes('vnext') ? 'create' : 'reject v5 ledger',
      result: 'PASS',
    }),
  )
} finally {
  await browser?.close()
  await server.close()
}
