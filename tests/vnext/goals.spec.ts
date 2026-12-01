import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import type { PlanBackup } from '../../src/core/plan-backup'
import { canonical } from '../../src/core/backup'
import { snapshotBeverage } from '../../src/core/drink-contract'

test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'UTC' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const center = (p: Page) => p.getByRole('region', { name: '我的计划' })
const day = (date: string) => new Date(date + 'T12:00:00Z')
const today = '2024-02-28',
  tomorrow = '2024-02-29',
  pause = '2024-03-01',
  medical = '2024-03-02'
async function settings(p: Page) {
  await p.getByRole('navigation').getByRole('button', { name: '设置' }).click()
  await expect(center(p)).toBeVisible()
}
async function form(p: Page, date: string, mode = 'target', scope = 'water', amount = '400') {
  const c = center(p)
  await c.getByLabel('计划模式').selectOption(mode)
  await c.getByLabel('生效日期').fill(date)
  if (mode !== 'paused') {
    await c.getByLabel('统计口径').selectOption(scope)
    if (mode === 'medical') await c.getByLabel('数值含义').selectOption('limit')
    await c.getByLabel(mode === 'medical' ? '自填医嘱数值（可空，mL）' : '目标（ml）').fill(amount)
  }
  await c.getByRole('button', { name: /^预览计划/ }).press('Enter')
  await expect(p.getByRole('dialog', { name: '确认计划变更' })).toBeVisible()
}
async function confirm(p: Page) {
  await button(p, '确认保存计划').press('Enter')
  await expect(center(p).getByRole('status')).toHaveText('计划已保存')
}
async function external(p: Page, info: TestInfo, name: string) {
  const download = p.waitForEvent('download')
  await button(p, '导出 JSON 备份').click()
  const file = await download,
    location = info.outputPath(name)
  await file.saveAs(location)
  const bytes = await readFile(location)
  return {
    location,
    name: file.suggestedFilename(),
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    file: JSON.parse(bytes.toString()) as PlanBackup,
  }
}
async function openFile(p: Page, file: string) {
  const pending = p.waitForEvent('filechooser')
  await button(p, '导入 JSON 备份').click()
  await (await pending).setFiles(file)
}
async function readyOffline(p: Page) {
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true }),
      )
  })
}
test('real plan editor previews all existing drinks, keeps keyboard focus, and rejects a competing tab', async ({
  page,
  context,
}, info) => {
  await page.clock.setFixedTime(day(today))
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await settings(page)
  await page.addStyleTag({ content: 'html{font-size:200% !important}' })
  const original = await external(page, info, 'before-preview.json')
  await form(page, today)
  await expect(page.getByRole('dialog')).toContainText('该日已记录总量 250 mL')
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('dialog')!.scrollWidth <= document.querySelector('dialog')!.clientWidth,
    ),
  ).toBe(true)
  await page.getByRole('dialog').screenshot({ path: info.outputPath('core07-preview-200.png') })
  await page.keyboard.press('Escape')
  await expect(button(page, '预览计划')).toBeFocused()
  expect((await external(page, info, 'dismissed-preview.json')).sha256).toBe(original.sha256)
  await form(page, today)
  await confirm(page)
  const other = await context.newPage()
  await other.clock.setFixedTime(day(today))
  await other.goto('./')
  await settings(other)
  await form(page, tomorrow)
  await form(other, tomorrow, 'target', 'known', '450')
  await confirm(other)
  await button(page, '确认保存计划').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('已有计划')
  await button(page, '返回修改').click()
  await button(page, '修改 ' + tomorrow).click()
  await form(page, tomorrow, 'target', 'known', '480')
  await confirm(page)
  await button(page, '取消 ' + tomorrow + ' 计划').click()
  await expect(page.getByRole('dialog')).toContainText('变更后 白水目标 400 mL')
  await confirm(page)
  await center(page).getByText('查看修订和取消记录').click()
  await expect(center(page)).toContainText('已取消 · 修订 3')
})
test('restores a physical v5 download into an empty profile, cold-starts offline and reproduces daily modes and amounts', async ({
  page,
  baseURL,
  browser,
}, info) => {
  test.setTimeout(90000)
  await page.clock.setFixedTime(day(today))
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await button(page, '管理杯子').click()
  await button(page, '添加杯子').click()
  await page.getByLabel('杯子名称').fill('合成茶杯')
  await page.getByLabel('整杯容量（mL）').fill('200')
  await page.getByLabel('饮品', { exact: true }).selectOption('tea')
  await button(page, '保存杯子').click()
  await expect(button(page, '归档 合成茶杯')).toBeVisible()
  await button(page, '关闭对话框').click()
  await page.getByRole('button', { name: /200 mL，合成茶杯/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('450')
  await settings(page)
  await form(page, today)
  await confirm(page)
  await form(page, tomorrow, 'target', 'known')
  await confirm(page)
  await form(page, pause, 'paused')
  await confirm(page)
  await form(page, medical, 'medical', 'known', '350')
  await expect(page.getByRole('dialog')).toContainText('现在先暂停普通提醒')
  await confirm(page)
  await form(page, '2024-03-04', 'target', 'water', '250')
  await confirm(page)
  const source = await external(page, info, 'physical-v5.json')
  expect(source.file.version).toBe(5)
  expect(source.file.planRevisions).toHaveLength(5)
  const dates = [today, tomorrow, pause, medical, '2024-03-04']
  async function days(p: Page) {
    const rows = []
    for (const date of dates) {
      await p.clock.setFixedTime(day(date))
      await p.goto(baseURL!)
      const home = p.locator('.daily-overview')
      await expect(home).toHaveAttribute('aria-busy', 'false')
      rows.push({
        date,
        total: await home.locator('.water-total strong').innerText(),
        policy: await home.locator('.daily-figures > p').first().innerText(),
        ring: await home.locator('.daily-ring b').allTextContents(),
      })
    }
    return rows
  }
  const expected = await days(page)
  expect(expected.map((e) => e.policy)).toEqual([
    expect.stringContaining('白水目标 400 mL · 计入 250 mL'),
    expect.stringContaining('已知非酒精饮品目标 400 mL'),
    expect.stringContaining('目标暂停'),
    expect.stringContaining('医嘱记录 · 上限 350 mL'),
    expect.stringContaining('白水目标 250 mL'),
  ])
  const folder = await mkdtemp(path.join(os.tmpdir(), 'water-core07-synthetic-'))
  let ctx = await chromium.launchPersistentContext(folder, {
    timezoneId: 'UTC',
    viewport: { width: 360, height: 800 },
  })
  try {
    let target = await ctx.newPage()
    await target.clock.setFixedTime(day(today))
    await target.goto(baseURL!)
    await readyOffline(target)
    await ctx.setOffline(true)
    await expect(target.locator('.water-total strong')).toHaveText('0')
    await settings(target)
    await openFile(target, source.location)
    await expect(target.getByRole('dialog')).toContainText('SHA-256 完整性校验通过')
    await expect(target.getByRole('dialog')).toContainText('现在先暂停普通提醒')
    await button(target, '确认导入').click()
    await expect(target.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
    await ctx.close()
    ctx = await chromium.launchPersistentContext(folder, {
      offline: true,
      timezoneId: 'UTC',
      viewport: { width: 360, height: 800 },
    })
    target = await ctx.newPage()
    const restored = await days(target)
    expect(restored).toEqual(expected)
    expect(restored[3].ring).toEqual([])
    await settings(target)
    const cold = await external(target, info, 'cold-independent-v5.json')
    for (const key of ['entities', 'details', 'cups', 'restorations', 'planRevisions'] as const)
      expect(cold.file[key]).toEqual(source.file[key])
    await target.getByRole('navigation').getByRole('button', { name: '历史' }).click()
    await target.getByLabel('查看日期').fill(today)
    await expect(target.getByText('白水目标 400 mL · 计入 250 mL', { exact: false })).toBeVisible()
    await target.clock.setFixedTime(day(medical))
    await target.goto(baseURL!)
    await target.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
    await expect(target.locator('.daily-overview')).toContainText('上限 350 mL · 计入 250 mL')
    await expect(target.locator('.daily-ring b')).toHaveCount(0)
    await target
      .locator('.daily-overview')
      .screenshot({ path: info.outputPath('core07-medical-offline.png') })
    await writeFile(
      info.outputPath('core07-files.json'),
      JSON.stringify(
        {
          synthetic: true,
          browser: browser.version(),
          offlineColdStart: true,
          days: restored,
          files: [source, cold].map(({ name, bytes, sha256 }) => ({ name, bytes, sha256 })),
        },
        null,
        2,
      ),
    )
  } finally {
    await ctx.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('C07-R1 home, selected day and monthly count agree after a detail-only file import and targeted restore', async ({
  page,
}, info) => {
  await page.clock.setFixedTime(day(today))
  await page.goto('./')
  const nav = (name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true })
  async function record(ml: number, beverage: 'water' | 'tea') {
    await nav('今天').click()
    await button(page, '＋ 自定义记录').click()
    await page.getByLabel('饮水量（ml）').fill(String(ml))
    await page.getByLabel('饮品', { exact: true }).selectOption(beverage)
    await button(page, '确认保存').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  async function verifyTotals(total: number, eligible: number, reachedDays: number) {
    const policy = '白水目标 200 mL · 计入 ' + eligible + ' mL'
    await nav('今天').click()
    await expect(page.locator('.water-total strong')).toHaveText(String(total))
    await expect(page.locator('.daily-overview')).toContainText(policy)
    await nav('历史').click()
    await expect(page.getByLabel('查看日期')).toHaveValue(today)
    await expect(page.locator('.caption').filter({ hasText: '合计' })).toContainText(
      '合计 ' + total + ' ml · ' + policy,
    )
    await expect(page.getByText(/已记录 \d+ 天 ·/)).toContainText(
      '已记录 1 天 · 已记录的计入量达到目标 ' + reachedDays + ' 天',
    )
  }

  await record(250, 'water')
  await settings(page)
  await form(page, today, 'target', 'water', '200')
  await confirm(page)
  await verifyTotals(250, 250, 1)
  await settings(page)
  const source = await external(page, info, 'original-water-v5.json')
  const { sha256: sourceHash, ...body } = JSON.parse(
    await readFile(source.location, 'utf8'),
  ) as PlanBackup & { sha256: string }
  expect(createHash('sha256').update(canonical(body)).digest('hex')).toBe(sourceHash)
  expect(body.details).toHaveLength(1)
  expect(body.details[0]).toMatchObject({ beverage: 'water', cup: null })
  const changed = {
    ...body,
    details: [{ ...body.details[0], beverage: 'tea', beverageSnapshot: snapshotBeverage('tea') }],
  }
  const replacement = info.outputPath('classification-tea-v5.json')
  await writeFile(
    replacement,
    JSON.stringify({ ...changed, sha256: createHash('sha256').update(canonical(changed)).digest('hex') }),
  )
  await openFile(page, replacement)
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('冲突策略').selectOption('replace')
  await expect(dialog).toContainText('按当前策略共变更 1 项')
  await button(page, '确认导入').click()
  await expect(page.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
  await page.reload()
  await verifyTotals(250, 0, 0)
  await page.screenshot({ path: info.outputPath('core07-r1-import-history.png'), fullPage: true })

  await record(10, 'tea')
  await settings(page)
  await button(page, '预览撤回导入').click()
  await button(page, '确认撤回本次导入').click()
  await expect(page.locator('.backup-center [role=status]')).toHaveText('已撤回本次导入')
  await page.reload()
  await verifyTotals(260, 250, 1)
  await page.screenshot({ path: info.outputPath('core07-r1-restored-history.png'), fullPage: true })
})
