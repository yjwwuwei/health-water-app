import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'America/New_York' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function open(page: Page) {
  await page.goto('./')
  await button(page, '状态与暂停 →').press('Enter')
  return page.getByRole('dialog', { name: '提醒控制中心' })
}
test('offline control center previews limits, saves a redacted diagnostics file, rejects ledger import, and clears only the journal', async ({
  page,
  context,
}, info) => {
  const dialog = await open(page)
  await expect(dialog.getByRole('heading', { name: '提醒控制中心' })).toBeFocused()
  await expect(dialog).toContainText('网页版 · 仅本机预览')
  await expect(dialog.getByRole('button', { name: '申请通知权限' })).toHaveCount(0)
  await dialog.screenshot({ path: info.outputPath('control-center-360.png') })
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  const unexpectedRequests: string[] = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (
      url.protocol.startsWith('http') &&
      (url.origin !== new URL(page.url()).origin ||
        request.method() !== 'GET' ||
        ['xhr', 'fetch', 'ping'].includes(request.resourceType()))
    )
      unexpectedRequests.push(request.method() + ' ' + url.pathname)
  })
  await dialog.getByLabel('每日发送上限').selectOption('2')
  await button(page, '预览防打扰调整').press('Enter')
  await expect(dialog).toContainText('每天最多 2 条')
  await button(page, '确认控制').press('Enter')
  await expect(dialog).toContainText('本机防打扰偏好已保存')
  await dialog.getByText('最近 1 条决策').click()
  await expect(dialog).toContainText('偏好提交')
  let downloads = 0
  page.on('download', () => {
    downloads++
  })
  await button(page, '预览脱敏诊断').click()
  await button(page, '取消导出').press('Enter')
  expect(downloads).toBe(0)
  await button(page, '预览脱敏诊断').click()
  await page.addStyleTag({ content: 'html{font-size:200% !important}' })
  const pre = dialog.getByLabel('诊断 JSON')
  await pre.scrollIntoViewIfNeeded()
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true)
  await dialog.screenshot({ path: info.outputPath('control-export-200.png') })
  const visible = await pre.innerText()
  const pending = page.waitForEvent('download')
  await button(page, '确认导出诊断文件').press('Enter')
  const file = await pending,
    disk = info.outputPath('reminder-diagnostics.json')
  await file.saveAs(disk)
  expect(await file.failure()).toBeNull()
  expect(file.suggestedFilename()).toBe('reminder-diagnostics.json')
  expect(await readFile(disk, 'utf8')).toBe(visible)
  expect(JSON.parse(visible)).toEqual({
    format: 'water-reminder-diagnostics',
    version: 1,
    events: [{ age: 'within-hour', event: 'config', reason: 'SAVED', submitted: false, generation: 1 }],
  })
  await expect(dialog).toContainText('已发起下载')
  await button(page, '清理日志').press('Enter')
  await button(page, '确认清理日志').press('Enter')
  await expect(dialog).toContainText('暂无决策记录')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '查看提醒状态与暂停')).toBeFocused()
  await button(page, '查看提醒状态与暂停').click()
  await expect(dialog).toContainText('每天最多 2 条普通提醒')
  await page.keyboard.press('Escape')
  const chooser = page.waitForEvent('filechooser')
  await button(page, '导入 JSON 备份').click()
  await (await chooser).setFiles(disk)
  await expect(page.locator('.backup-center [role=alert]')).toContainText(/备份|格式/)
  await expect(page.getByRole('dialog', { name: '确认导入备份' })).toHaveCount(0)
  expect(unexpectedRequests).toEqual([])
})
test('a second window cannot confirm an outdated frequency preview', async ({ page, context }) => {
  const first = await open(page),
    other = await context.newPage(),
    second = await open(other)
  await second.getByLabel('每日发送上限').selectOption('1')
  await button(other, '预览防打扰调整').click()
  await first.getByLabel('每日发送上限').selectOption('3')
  await button(page, '预览防打扰调整').click()
  await button(page, '确认控制').click()
  await expect(first).toContainText('本机防打扰偏好已保存')
  await expect(second).toContainText('每天最多 3 条普通提醒')
  await expect(button(other, '确认控制')).toHaveCount(0)
  await other.close()
})
