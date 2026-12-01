import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

async function facts(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('health-water-v3')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const tx = db.transaction(['entities', 'meta']),
      read = <T>(r: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          r.onsuccess = () => resolve(r.result)
          r.onerror = () => reject(r.error)
        })
    const [entities, meta] = await Promise.all([
      read(tx.objectStore('entities').getAll()),
      read(tx.objectStore('meta').getAll()),
    ])
    db.close()
    return {
      entities,
      reminders: meta.find((x) => x.key === 'reminders')?.value ?? null,
      cups: meta.find((x) => x.key === 'cups:guest')?.value ?? null,
      progress: meta.find((x) => x.key === 'onboarding:v1:guest')?.value,
    }
  })
}
test('a delayed migration cannot offer setup before identity and profile binding are ready', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const list = IDBFactory.prototype.databases
    IDBFactory.prototype.databases = async function () {
      await new Promise<void>((resolve) => {
        window.addEventListener('fixture-continue-migration', () => resolve(), { once: true })
        document.documentElement.dataset.fixtureMigration = 'waiting'
      })
      return list.call(this)
    }
  })
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-fixture-migration', 'waiting')
  await expect(page.getByText('正在读取本地记录…')).toBeVisible()
  await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-continue-migration')))
  await expect(page.getByRole('button', { name: '设置我的习惯' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ })).toBeVisible()
})
test('fresh cached Web opens offline, supports keyboard and skips every option without business writes', async ({
  page,
  context,
  baseURL,
}, info) => {
  const external: string[] = []
  context.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(baseURL!).origin)
      external.push(new URL(r.url()).origin)
  })
  await page.setViewportSize({ width: 360, height: 800 })
  // Pre-cache the production shell without starting React or creating a ledger.
  await page.goto('manifest.json')
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('./sw.js')
    await navigator.serviceWorker.ready
  })
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  await context.setOffline(true)
  await page.goto('./')
  const habits = page.getByRole('button', { name: '设置我的习惯' })
  await expect(habits).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const cup = page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ })
  await expect(cup).toBeInViewport()
  await page.screenshot({ path: info.outputPath('core02-home.png'), fullPage: true })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await habits.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('常用杯选择')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(habits).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '跳过选杯' }).click()
  const goal = page.getByRole('dialog', { name: '设置个人目标' })
  await expect(goal.getByLabel('首个目标（mL）')).toHaveValue('')
  await expect(goal.locator('label')).toHaveCSS('font-size', '28px')
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('dialog')].every((d) => d.scrollWidth <= d.clientWidth + 1),
    ),
  ).toBe(true)
  await goal.getByRole('button', { name: '跳过目标' }).focus()
  await goal.screenshot({ path: info.outputPath('core02-goal-200.png') })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('此平台没有可用的原生后台提醒')
  await page.getByRole('button', { name: '完成入门设置' }).click()
  await expect(habits).toHaveCount(0)
  const skipped = await facts(page)
  expect(skipped.entities).toEqual([])
  expect(skipped.reminders).toBeNull()
  expect(skipped.cups).toBeNull()
  await cup.dblclick({ delay: 30 })
  await expect(page.locator('.water-total strong')).toHaveText('500')
  await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
  await expect(page.locator('.water-total strong')).toHaveText('250')
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await expect(page.locator('.record-list li')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.water-total strong')).toHaveText('250')
  await expect(habits).toHaveCount(0)
  expect(external).toEqual([])
  await writeFile(
    info.outputPath('core02-offline.json'),
    JSON.stringify({
      synthetic: true,
      browser: context.browser()?.version(),
      viewport: 360,
      rootFont: '200%',
      firstAppLaunchOffline: true,
      networkOriginsOutsideApp: external,
      afterSkip: { goals: 0, reminderWrites: 0, cupWrites: 0 },
      independentCups: 2,
      undo: 1,
      coldTotal: 250,
    }),
  )
})
test('two windows keep drafts isolated, retry a failed save, resume and retain an explicitly dated goal', async ({
  page,
  context,
}, info) => {
  await page.goto('./')
  const other = await context.newPage()
  await other.goto('./')
  for (const p of [page, other]) await p.getByRole('button', { name: '设置我的习惯' }).click()
  await other.getByLabel('常用杯选择').selectOption('cup:daily-mug')
  await page.getByLabel('常用杯选择').selectOption('custom')
  await page.getByLabel('杯子名称').fill('晨间杯')
  await page.getByLabel('杯子容量（mL）').fill('321')
  await page.getByRole('dialog').screenshot({ path: info.outputPath('core02-cup-draft.png') })
  expect((await facts(page)).cups).toBeNull()
  expect((await facts(page)).entities).toEqual([])
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (v, key) {
      if (this.name === 'meta' && v.key === 'onboarding:v1:guest') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('合成配额不足', 'QuotaExceededError')
      }
      return key === undefined ? put.call(this, v) : put.call(this, v, key)
    }
  })
  await page.getByRole('button', { name: '保存常用杯' }).click()
  await expect(page.getByRole('alert')).toContainText('配额')
  expect((await facts(page)).cups).toBeNull()
  await page.getByRole('button', { name: '保存常用杯' }).click()
  await expect(page.getByRole('dialog', { name: '设置个人目标' })).toBeVisible()
  await other.getByRole('button', { name: '保存常用杯' }).click()
  await expect(other.getByRole('alert')).toContainText('另一窗口')
  await other.getByRole('button', { name: '暂时退出' }).click()
  await page.getByLabel('首个目标（mL）').fill('1777')
  await page.reload()
  await page.getByRole('button', { name: '设置我的习惯' }).click()
  await expect(page.getByLabel('首个目标（mL）')).toHaveValue('')
  await page.getByLabel('首个目标（mL）').fill('1234')
  await page.getByRole('button', { name: /确认从 .* 生效/ }).click()
  await page.getByRole('button', { name: '完成入门设置' }).click()
  await expect(page.getByText('饮品总量目标 1,234 mL')).toBeVisible()
  await expect(page.getByRole('button', { name: /^\+ 321 mL，晨间杯/ })).toBeVisible()
  const f = await facts(page)
  expect(f.cups.filter((c: { label: string }) => c.label === '晨间杯')).toHaveLength(1)
  expect(f.entities).toHaveLength(1)
  expect(f.entities[0]).toMatchObject({ kind: 'goal', version: 1, amountMl: 1234 })
  await writeFile(
    info.outputPath('core02-concurrent.json'),
    JSON.stringify({
      synthetic: true,
      windows: 2,
      failedWriteRolledBack: true,
      staleWindowRejected: true,
      discardedUnsavedGoal: 1777,
      savedGoal: 1234,
      savedCupMl: 321,
      cupCopies: 1,
    }),
  )
})
test('an existing legacy guest keeps its records and goal; re-entry is voluntary and exits to the existing settings', async ({
  page,
}) => {
  await page.goto('manifest.json')
  await page.evaluate(() =>
    localStorage.setItem('waterData', JSON.stringify({ records: { '2024-02-29': 355 }, goal: 1450 })),
  )
  await page.goto('./')
  await expect(page.getByText('饮品总量目标 1,450 mL')).toBeVisible()
  await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '重新查看入门设置' }).click()
  await page.getByRole('button', { name: '跳过选杯' }).click()
  await expect(page.getByRole('dialog')).toContainText('已有目标 1450 mL，生效日期')
  await page.getByRole('button', { name: '查看目标设置' }).click()
  await expect(page.getByRole('heading', { name: '每天的饮水目标' })).toBeFocused()
  await expect(page.getByLabel('目标（ml）')).toHaveValue('')
  await expect(page.getByText(/新设置生效日期 \d{4}-\d{2}-\d{2}/)).toBeVisible()
  expect((await facts(page)).entities.map((e) => e.amountMl).sort()).toEqual([1450, 355])
})
test('the invitation opens the real backup center and a completed import invalidates the other window draft', async ({
  page,
  context,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: '设置我的习惯' }).click()
  await page.getByLabel('常用杯选择').selectOption('cup:daily-mug')
  const writer = await context.newPage()
  await writer.goto('./')
  await writer.getByRole('button', { name: '已有备份？导入' }).click()
  const chooser = writer.getByRole('button', { name: '导入 JSON 备份' })
  await expect(chooser).toBeFocused()
  const picked = writer.waitForEvent('filechooser')
  await chooser.click()
  await (
    await picked
  ).setFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'health-water',
        version: 3,
        exportedAt: '2026-01-01T12:00:00Z',
        entities: [],
      }),
    ),
  })
  await expect(writer.getByRole('dialog')).toBeVisible()
  await writer.getByRole('button', { name: '确认导入', exact: true }).click()
  await expect(writer.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '保存常用杯' }).click()
  await expect(page.getByRole('alert')).toContainText('已导入')
  await page.getByRole('button', { name: '暂时退出' }).click()
  await page.reload()
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
})
test('unreadable installation preferences leave quick recording available and offer an explicit retry', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (
        this.name === 'meta' &&
        key === 'onboarding:v1:guest' &&
        !sessionStorage.getItem('fixtureAllowRead')
      )
        throw new Error('合成入门读取故障')
      return get.call(this, key)
    }
  })
  await page.goto('./')
  await expect(page.getByRole('alert')).toContainText('合成入门读取故障')
  await page.getByRole('button', { name: /^\+ 100 mL，小玻璃杯/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('100')
  await page.evaluate(() => sessionStorage.setItem('fixtureAllowRead', 'yes'))
  await page.getByRole('button', { name: '重试读取入门设置' }).click()
  await page.getByRole('button', { name: '直接开始记录' }).click()
  await expect(page.locator('#shelf-heading')).toBeFocused()
  expect((await facts(page)).progress.step).toBe('finished')
})
