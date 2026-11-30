import assert from 'node:assert/strict'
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
  console.log(JSON.stringify({ mode, browser: browser.version(), smoke: 'record + reload', result: 'PASS' }))
} finally {
  await browser?.close()
  await server.close()
}
