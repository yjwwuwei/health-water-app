import { test, expect, type Page } from '@playwright/test'
test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'Asia/Kathmandu' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function settings(p: Page) {
  await p.goto('./')
  await p.getByRole('navigation').getByRole('button', { name: '设置' }).click()
  await button(p, '编辑作息与预览').click()
  await expect(p.getByRole('dialog', { name: '我的提醒作息' })).toBeVisible()
}
test('seven-day rhythm preview cancels without writes and saves editable weekday and weekend windows offline', async ({
  page,
  context,
}, info) => {
  await page.clock.setFixedTime(new Date('2026-11-30T02:00:00Z'))
  await settings(page)
  await button(page, '工作日与休息日').click()
  await button(page, '添加清醒区间').click()
  await page.getByRole('group', { name: '清醒 3' }).getByLabel('开始').fill('22:00')
  await page.getByRole('group', { name: '清醒 3' }).getByLabel('结束').fill('06:00')
  await button(page, '预览未来 7 天').press('Enter')
  await expect(page.locator('.rhythm-preview li')).toHaveCount(7)
  await page.keyboard.press('Escape')
  await expect(button(page, '编辑作息与预览')).toBeFocused()
  await button(page, '编辑作息与预览').click()
  await expect(page.getByRole('group', { name: '清醒 2' })).toHaveCount(0)
  await button(page, '工作日与休息日').click()
  const editor = page.getByRole('dialog')
  await editor
    .getByRole('heading', { name: '我的提醒作息' })
    .evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await editor.screenshot({ path: info.outputPath('rhythm-editor.png') })
  await button(page, '预览未来 7 天').press('Enter')
  const heading = editor.getByRole('heading', { name: '七天作息预览' })
  await heading.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await editor.screenshot({ path: info.outputPath('rhythm-seven-days.png') })
  await page.addStyleTag({ content: 'html{font-size:200% !important}' })
  await button(page, '预览未来 7 天').press('Enter')
  const dialog = page.getByRole('dialog')
  expect(await page.evaluate(() => new Date().getTimezoneOffset())).toBe(-345)
  await expect(dialog).toContainText(
    await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
  )
  const widths = await dialog.evaluate((d) => ({
    content: d.scrollWidth,
    viewport: d.clientWidth,
    overflowing: [...d.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > d.getBoundingClientRect().right)
      .map((el) => [el.tagName, el.getAttribute('class'), Math.round(el.getBoundingClientRect().width)]),
  }))
  expect(widths.content, JSON.stringify(widths)).toBeLessThanOrEqual(widths.viewport)
  await heading.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await dialog.screenshot({ path: info.outputPath('rhythm-week-200.png') })
  const other = await context.newPage()
  await other.clock.setFixedTime(new Date('2026-11-30T02:00:00Z'))
  await settings(other)
  await button(other, '夜班示例').click()
  await button(other, '预览未来 7 天').click()
  await button(page, '保存本机作息').press('Enter')
  await expect(page.getByText('本机作息已保存。网页版仅提供预览。')).toBeVisible()
  await button(other, '保存本机作息').click()
  await expect(other.getByRole('alert')).toContainText('已变化')
  await expect(other.getByRole('group', { name: '清醒 1' }).getByLabel('开始')).toHaveValue('22:00')
  await other.close()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await settings(page)
  await expect(page.getByRole('group', { name: '清醒 2' })).toBeVisible()
  await expect(page.getByRole('group', { name: '静音 1' }).getByLabel('结束')).toHaveValue('13:30')
  await page.getByRole('group', { name: '清醒 1' }).getByLabel('开始').fill('22:00')
  await page.getByRole('group', { name: '清醒 1' }).getByLabel('结束').fill('06:00')
  await button(page, '添加静音区间').click()
  await page.getByRole('group', { name: '静音 2' }).getByLabel('开始').fill('23:30')
  await page.getByRole('group', { name: '静音 2' }).getByLabel('结束').fill('01:00')
  await button(page, '预览未来 7 天').click()
  await button(page, '保存本机作息').click()
  await expect(page.getByText('本机作息已保存。网页版仅提供预览。')).toBeVisible()
  await settings(page)
  await expect(page.getByRole('group', { name: '清醒 1' }).getByLabel('结束')).toHaveValue('06:00')
  await expect(page.getByRole('group', { name: '静音 2' }).getByLabel('结束')).toHaveValue('01:00')
})
