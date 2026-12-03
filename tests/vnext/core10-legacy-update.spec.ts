import { expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { button, outside } from './core10-fixture'
import { ready, rollout, update } from './core10-rollout'

const baseline = '076b780cce0cea66f074d1736c99a166e35cce1c'
const candidate = path.resolve('dist')
let archived: string
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
async function entry(root: string) {
  return JSON.parse(await readFile(path.join(root, '.vite/manifest.json'), 'utf8'))['index.html']
    .file as string
}
test.beforeAll(async () => {
  // Allow a cold lockfile install in this build-only hook. Browser assertions keep their normal budgets.
  test.setTimeout(180000)
  archived = await mkdtemp(path.join(os.tmpdir(), 'water-core10-frozen-'))
  const tar = path.join(archived, 'source.tar')
  execFileSync('git', ['archive', '--format=tar', '-o', tar, baseline])
  execFileSync('tar', ['-xf', tar, '-C', archived])
  const npm = process.env.npm_execpath
  const run = (args: string[]) =>
    npm
      ? execFileSync(process.execPath, [npm, ...args], { cwd: archived })
      : execFileSync('npm', args, { cwd: archived })
  run(['ci', '--prefer-offline', '--no-audit', '--no-fund'])
  run(['run', 'build:vnext'])
  expect(await entry(path.join(archived, 'dist'))).not.toBe(await entry(candidate))
})
test.afterAll(async () => {
  if (archived) await rm(archived, { recursive: true, force: true })
})
const cup = (page: Page, size: number) =>
  page.getByRole('button', { name: new RegExp('^\\+ ' + size + ' mL，') })
const appEntry = (page: Page) => page.locator('script[type=module][src]').getAttribute('src')
const settings = (page: Page) => page.getByRole('navigation').getByRole('button', { name: '设置' }).click()
const guide = (page: Page) => page.getByRole('complementary', { name: '应用更新' })
async function confirmOld(
  page: Page,
  context: BrowserContext,
  host: Awaited<ReturnType<typeof rollout>>,
  info: TestInfo,
  beforeClick?: () => Promise<void>,
) {
  const oldButton = button(page, '保存并更新')
  const installed = context.waitForEvent('serviceworker')
  host.deploy()
  await update(page)
  const worker = await installed
  // Passive observation on the delivered candidate worker. The frozen page supplies every message itself.
  await worker.evaluate(() =>
    self.addEventListener('message', (e) => {
      if (e.data === 'ACTIVATE_UPDATE')
        Reflect.set(self, 'observedLegacyMessage', { data: e.data, ports: e.ports.length })
    }),
  )
  await expect(oldButton).toBeEnabled()
  await beforeClick?.()
  await oldButton.click()
  await expect(oldButton).toBeDisabled()
  const received = () => worker.evaluate(() => Reflect.get(self, 'observedLegacyMessage'))
  await expect.poll(received).toEqual({ data: 'ACTIVATE_UPDATE', ports: 0 })
  await writeFile(
    info.outputPath('legacy-wire.json'),
    JSON.stringify({ baseline, wire: await received(), disabled: await oldButton.isDisabled() }) + '\n',
  )
  await page.screenshot({ path: info.outputPath('legacy-confirmed.png') })
  return worker
}
async function newCompanion(context: BrowserContext, url: string) {
  const companion = await context.newPage()
  await companion.goto(url)
  await ready(companion)
  expect(await appEntry(companion)).toContain(await entry(candidate))
  return companion
}
async function activated(observer: Page, url: string) {
  return observer.evaluate(async (url) => {
    const reg = await navigator.serviceWorker.getRegistration(url)
    return !!reg && !reg.waiting && reg.active?.state === 'activated'
  }, url)
}

test('the single frozen client can finish its pending update without clearing data', async ({
  page,
  context,
}, info) => {
  const host = await rollout(path.join(archived, 'dist'), candidate)
  try {
    await page.goto(host.url)
    await ready(page)
    expect(await appEntry(page)).toContain(await entry(path.join(archived, 'dist')))
    await cup(page, 100).click()
    await expect(page.locator('.water-total strong')).toHaveText('100')
    const companion = await context.newPage()
    await confirmOld(page, context, host, info, async () => {
      await companion.goto(host.url)
      await ready(companion)
      expect(await appEntry(companion)).toContain(await entry(candidate))
      await expect(button(companion, '确认更新')).toBeVisible()
    })
    const observer = await context.newPage()
    await observer.goto(new URL('/', host.url).href)
    await expect(guide(companion)).toContainText('已收到旧版的更新请求')
    await expect(button(companion, '确认更新')).toHaveCount(0)
    await companion.close()
    expect(await activated(observer, host.url)).toBe(false)
    await page.close()
    await expect.poll(() => activated(observer, host.url)).toBe(true)
    await context.setOffline(true)
    const offline = await context.newPage()
    await offline.goto(host.url)
    await ready(offline)
    expect(await appEntry(offline)).toContain(await entry(candidate))
    await expect(offline.locator('.water-total strong')).toHaveText('100')
  } finally {
    await host.close()
  }
})

test('two frozen clients preserve a draft, defer migration, then reopen their complete v5 ledger offline', async ({
  playwright,
}, info) => {
  const oldDist = path.join(archived, 'dist')
  const host = await rollout(oldDist, candidate)
  const profile = await mkdtemp(path.join(os.tmpdir(), 'water-core10-legacy-profile-'))
  let ctx = await playwright.chromium.launchPersistentContext(profile, {
    viewport: { width: 390, height: 844 },
  })
  try {
    const first = ctx.pages()[0]
    await first.goto(host.url)
    await ready(first)
    expect(await appEntry(first)).toContain(await entry(oldDist))
    await button(first, '管理杯子').click()
    await button(first, '编辑杯子 小玻璃杯').click()
    await first.getByLabel('杯子名称').fill('迁移用量杯')
    await button(first, '保存杯子').click()
    await expect(button(first, '编辑杯子 迁移用量杯')).toBeVisible()
    await button(first, '关闭对话框').click()
    await cup(first, 250).click()
    await button(first, '查看历史 →').click()
    await button(first, '删除 250 毫升记录').click()
    await first
      .getByRole('dialog')
      .getByRole('button', { name: /确认删除/ })
      .click()
    await button(first, '恢复为新记录').click()
    await expect(first.locator('.record-list li')).toHaveCount(1)
    await settings(first)
    const plan = first.getByRole('region', { name: '我的计划' })
    await plan.getByLabel('目标（ml）').fill('700')
    await button(first, '预览计划').click()
    await button(first, '确认保存计划').click()
    await expect(plan.getByRole('status')).toHaveText('计划已保存')
    const other = await ctx.newPage()
    await other.goto(host.url)
    await ready(other)
    expect(await appEntry(other)).toContain(await entry(oldDist))
    await button(other, '＋ 自定义记录').click()
    await other.getByLabel('饮水量（ml）').fill('317')
    await other.evaluate(() =>
      caches
        .open('unrelated-app-fixture')
        .then((cache) => cache.put('preserved.txt', new Response('intact'))),
    )
    const times = await Promise.all([first, other].map((p) => p.evaluate(() => performance.timeOrigin)))
    await confirmOld(first, ctx, host, info)
    const companion = await newCompanion(ctx, host.url)
    await other.screenshot({ path: info.outputPath('legacy-other-draft.png') })
    await companion.screenshot({ path: info.outputPath('companion-on-open.png') })
    await expect(guide(companion)).toContainText('已收到旧版的更新请求')
    await expect(guide(companion)).toContainText('逐个保存')
    await companion.screenshot({ path: info.outputPath('legacy-migration-steps.png') })
    await button(companion, '稍后').click()
    await settings(companion)
    await expect(button(companion, '查看更新')).toBeVisible()
    await button(companion, '查看更新').click()
    await expect(guide(companion)).toContainText('已收到旧版的更新请求')
    expect(await Promise.all([first, other].map((p) => p.evaluate(() => performance.timeOrigin)))).toEqual(
      times,
    )
    await expect(other.getByLabel('饮水量（ml）')).toHaveValue('317')
    await button(other, '确认保存').click()
    await expect(other.locator('.water-total strong')).toHaveText('567')
    const before = await outside(first, info.outputPath('legacy-before-v5.json'))
    expect(before.data.version).toBe(5)
    expect(before.data.entities).toHaveLength(3)
    expect(before.data.entities.filter((e) => e.deleted)).toHaveLength(1)
    expect(before.data.restorations).toHaveLength(1)
    expect(before.data.planRevisions).toHaveLength(1)
    expect(before.data.cups.some((c) => c.label === '迁移用量杯')).toBe(true)
    const observer = await ctx.newPage()
    await observer.goto(new URL('/', host.url).href)
    await first.close()
    await companion.close()
    expect(await activated(observer, host.url)).toBe(false)
    await expect(other.locator('.water-total strong')).toHaveText('567')
    await ctx.setOffline(true)
    await other.close()
    await expect.poll(() => activated(observer, host.url)).toBe(true)
    await ctx.close()
    ctx = await playwright.chromium.launchPersistentContext(profile, {
      offline: true,
      viewport: { width: 390, height: 844 },
    })
    const offline = ctx.pages()[0]
    await offline.goto(host.url)
    await ready(offline)
    expect(await offline.evaluate(() => navigator.onLine)).toBe(false)
    expect(await appEntry(offline)).toContain(await entry(candidate))
    await expect(offline.locator('.water-total strong')).toHaveText('567')
    await offline.screenshot({ path: info.outputPath('legacy-offline-reopen.png') })
    await settings(offline)
    const after = await outside(offline, info.outputPath('legacy-after-v5.json'))
    expect(after.data.version).toBe(5)
    const fields = ['entities', 'details', 'cups', 'restorations', 'planRevisions'] as const
    for (const key of fields) expect(after.data[key]).toEqual(before.data[key])
    expect(
      await offline.evaluate(async () =>
        (await (await caches.open('unrelated-app-fixture')).match('preserved.txt'))?.text(),
      ),
    ).toBe('intact')
    await writeFile(
      info.outputPath('legacy-migration.json'),
      JSON.stringify(
        {
          baseline,
          initialEntry: await entry(oldDist),
          candidateEntry: await entry(candidate),
          workers: await Promise.all(
            [oldDist, candidate].map(async (root) => hash(await readFile(path.join(root, 'sw.js')))),
          ),
          files: [before, after].map((f) => ({ bytes: f.size, sha256: f.sha256 })),
          matched: fields,
          entities: after.data.entities.length,
          tombstones: 1,
          restorations: 1,
          planRevisions: 1,
          cups: after.data.cups.length,
          deferred: true,
          oldPagesRetained: true,
          offlineColdStart: true,
        },
        null,
        2,
      ) + '\n',
    )
  } finally {
    await ctx.close()
    await host.close()
    await rm(profile, { recursive: true, force: true })
  }
})
