import { test, expect, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { createHash } from 'node:crypto'
import { button, injectReceiptFault, outside, stored } from './core10-fixture'

const base = '/health-water-app/'
const a = path.resolve('dist')
let b: string
let entryA: string, entryB: string, lazyA: string
async function manifest(root: string) {
  return JSON.parse(await readFile(path.join(root, '.vite/manifest.json'), 'utf8'))
}
test.beforeAll(async () => {
  b = await mkdtemp(path.join(os.tmpdir(), 'water-core10-build-'))
  // Build B with the repository's production config and a harmless build marker in the actual entry.
  await build({
    mode: 'vnext',
    logLevel: 'error',
    build: { outDir: b, emptyOutDir: true },
    plugins: [
      {
        name: 'core10-build-fixture',
        enforce: 'pre',
        transform(source, id) {
          if (id.endsWith('/src/App.tsx'))
            return "document.documentElement.dataset.fixtureBuild='B'\n" + source
        },
      },
    ],
  })
  const first = await manifest(a),
    second = await manifest(b)
  entryA = first['index.html'].file
  entryB = second['index.html'].file
  lazyA = first['src/ui/Leaderboard.tsx'].file
  expect(entryA).not.toBe(entryB)
  expect(await readFile(path.join(a, 'sw.js'), 'utf8')).not.toBe(
    await readFile(path.join(b, 'sw.js'), 'utf8'),
  )
})
test.afterAll(async () => {
  if (b) await rm(b, { recursive: true, force: true })
})
type Fault = '404' | 'interrupted' | 'worker-quota'
async function site(fault?: Fault) {
  let root = a,
    failures = 0
  const server = createServer(async (req, res) => {
    const name = new URL(req.url!, 'http://localhost').pathname
    if (!name.startsWith(base)) {
      res.writeHead(404).end()
      return
    }
    const file = name.slice(base.length) || 'index.html'
    const target = path.resolve(root, file)
    if (!target.startsWith(root + path.sep)) {
      res.writeHead(403).end()
      return
    }
    try {
      let bytes = await readFile(target)
      if (root === b && fault && file === entryB && fault !== 'worker-quota') {
        failures++
        if (fault === '404') res.writeHead(404).end()
        else {
          res.writeHead(200, { 'Content-Type': 'application/javascript', 'Content-Length': bytes.length })
          res.write(bytes.subarray(0, 32))
          res.socket?.destroy()
        }
        return
      }
      if (root === b && file === 'sw.js' && fault === 'worker-quota') {
        failures++
        bytes = Buffer.concat([
          Buffer.from(
            "Cache.prototype.addAll=async()=>{throw new DOMException('fixture quota','QuotaExceededError')}\n",
          ),
          bytes,
        ])
      }
      const types: Record<string, string> = {
        '.js': 'application/javascript',
        '.html': 'text/html',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
      }
      res
        .writeHead(200, {
          'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        .end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: 'http://127.0.0.1:' + (server.address() as AddressInfo).port + base,
    deploy() {
      root = b
    },
    failures: () => failures,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}
async function ready(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
      )
  })
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
}
async function update(page: Page) {
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update()
  })
}
async function tab(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}
const cup = (page: Page, amount: number) =>
  page.getByRole('button', { name: new RegExp('^\\+ ' + amount + ' mL，') })
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

test('real A/B rollout preserves the complete offline ledger and protects other windows and in-flight receipts', async ({
  page,
  context,
}, info) => {
  const host = await site()
  try {
    await page.goto(host.url)
    await ready(page)
    await cup(page, 250).click()
    await button(page, '查看历史 →').click()
    await button(page, '删除 250 毫升记录').click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /确认删除/ })
      .click()
    await button(page, '恢复为新记录').click()
    await expect(page.locator('.record-list li')).toHaveCount(1)
    await tab(page, '设置')
    const plan = page.getByRole('region', { name: '我的计划' })
    await plan.getByLabel('目标（ml）').fill('700')
    await button(page, '预览计划').click()
    await button(page, '确认保存计划').click()
    await expect(plan.getByRole('status')).toHaveText('计划已保存')
    const other = await context.newPage()
    await other.goto(host.url)
    await ready(other)
    const cachedOld = await other.evaluate(async (file) => (await fetch(file)).text(), base + lazyA)
    expect(hash(Buffer.from(cachedOld))).toBe(hash(await readFile(path.join(a, lazyA))))
    await page.evaluate(() =>
      caches.open('separate-application-cache').then((c) => c.put('separate.txt', new Response('unchanged'))),
    )
    host.deploy()
    await update(page)
    await button(page, '稍后').click()
    await tab(page, '今天')
    await cup(page, 100).click()
    await expect(page.locator('.water-total strong')).toHaveText('350')
    await tab(page, '设置')
    await button(page, '查看更新').click()
    await button(other, '＋ 自定义记录').click()
    await other.getByLabel('饮水量（ml）').fill('317')
    await button(page, '确认更新').click()
    await expect(page.locator('#water-update')).toContainText('其他窗口有未保存')
    await expect(other.getByLabel('饮水量（ml）')).toHaveValue('317')
    await other.keyboard.press('Escape')
    await injectReceiptFault(other, 'hold-ack')
    await cup(other, 100).click()
    await expect(other.locator('html')).toHaveAttribute('data-receipt', 'committed')
    await button(page, '确认更新').click()
    await expect(page.locator('#water-update')).toContainText('正在提交')
    await other.evaluate(() => window.dispatchEvent(new Event('test-release-receipt')))
    await expect(other.locator('.shelf')).toHaveAttribute('data-update-busy', 'false')
    const before = await outside(page, info.outputPath('core10-build-a.json'))
    expect(before.data.version).toBe(5)
    expect(before.data.planRevisions).toHaveLength(1)
    expect(before.data.entities.filter((e) => e.deleted)).toHaveLength(1)
    expect(before.data.restorations).toHaveLength(1)
    expect(before.data.cups.length).toBeGreaterThan(0)
    await plan.getByLabel('目标（ml）').fill('701')
    await button(page, '确认更新').click()
    await expect(button(page, '放弃本页未保存内容并更新')).toBeVisible()
    await page.screenshot({ path: info.outputPath('core10-update-draft.png') })
    await page.evaluate(() => {
      const b = [...document.querySelectorAll<HTMLButtonElement>('#water-update button')][0]
      b.click()
      b.click()
    })
    await expect(page.locator('html')).toHaveAttribute('data-fixture-build', 'B')
    await expect(page.locator('.water-total strong')).toHaveText('450')
    expect(await other.locator('html').getAttribute('data-fixture-build')).toBeNull()
    await context.setOffline(true)
    expect(await other.evaluate(async (file) => (await fetch(file)).text(), base + lazyA)).toBe(cachedOld)
    await other.close()
    await page.close()
    const reopened = await context.newPage()
    await reopened.goto(host.url)
    await ready(reopened)
    await expect(reopened.locator('html')).toHaveAttribute('data-fixture-build', 'B')
    await tab(reopened, '设置')
    const after = await outside(reopened, info.outputPath('core10-build-b.json'))
    for (const field of ['entities', 'planRevisions', 'restorations', 'cups', 'details'] as const)
      expect(after.data[field]).toEqual(before.data[field])
    expect(
      await reopened.evaluate(
        async () => !!(await (await caches.open('separate-application-cache')).match('separate.txt')),
      ),
    ).toBe(true)
    await writeFile(
      info.outputPath('core10-two-builds.json'),
      JSON.stringify(
        {
          synthetic: true,
          entryA,
          entryB,
          lazyA,
          workerSHA256: [
            hash(await readFile(path.join(a, 'sw.js'))),
            hash(await readFile(path.join(b, 'sw.js'))),
          ],
          files: [before, after].map((f) => ({ bytes: f.size, sha256: f.sha256 })),
          matched: ['entities', 'planRevisions', 'restorations', 'cups', 'details'],
        },
        null,
        2,
      ),
    )
  } finally {
    await host.close()
  }
})
for (const fault of ['404', 'interrupted', 'worker-quota'] as const) {
  test(
    'retains the A offline shell and ledger after actual worker installation fails with ' + fault,
    async ({ page, context }) => {
      const host = await site(fault)
      try {
        await page.goto(host.url)
        await ready(page)
        await cup(page, 100).click()
        await expect(page.locator('.water-total strong')).toHaveText('100')
        const before = await stored(page)
        host.deploy()
        await update(page)
        await tab(page, '设置')
        await expect(page.getByRole('region', { name: '离线与恢复' })).toContainText('未完成安装')
        expect(host.failures()).toBeGreaterThan(0)
        expect(
          await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting),
        ).toBe(false)
        await context.setOffline(true)
        await page.reload()
        await ready(page)
        expect(await page.locator('html').getAttribute('data-fixture-build')).toBeNull()
        expect(await stored(page)).toEqual(before)
        await cup(page, 100).click()
        await expect(page.locator('.water-total strong')).toHaveText('200')
      } finally {
        await host.close()
      }
    },
  )
}
