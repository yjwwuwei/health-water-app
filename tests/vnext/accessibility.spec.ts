import { test, expect } from '@playwright/test'
test('small screen at 200% supports keyboard recording, focus return and settings', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-11-30T10:29:59Z'))
  await page.goto('./')
  await expect(page.locator('.vnext')).toBeVisible()
  await page.addStyleTag({ content: 'html { font-size:200% !important }' })
  const add = page.getByRole('button', { name: '＋ 自定义记录' })
  await add.focus()
  await page.clock.setFixedTime(new Date('2026-11-30T10:30:01Z'))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('饮水量（ml）').fill('185')
  await page.getByRole('button', { name: '确认保存' }).press('Enter')
  await expect(page.locator('.water-total strong')).toHaveText('185')
  await expect(add).toBeFocused()
  const undo = page.getByRole('button', { name: '撤销刚才那一笔' })
  await undo.press('Enter')
  await expect(page.locator('.water-total strong')).toHaveText('0')
  await page.getByRole('button', { name: /^(设置|我的)$/ }).press('Enter')
  await expect(page.getByLabel('开启饮水提醒')).toBeDisabled()
  await expect(page.getByRole('button', { name: '导入 JSON 备份' })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('settings-dark-200.png'), fullPage: true })
})

test('theme text and focus tokens meet contrast thresholds on their surface', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('./')
    await expect(page.locator('.vnext')).toBeVisible()
    const ratios = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      const luminance = (key: string) => {
        const paint = document.createElement('canvas').getContext('2d')!
        paint.fillStyle = style.getPropertyValue(key).trim()
        const hex = paint.fillStyle.slice(1)
        const [r, g, b] = [0, 2, 4].map((i) => {
          const c = parseInt(hex.slice(i, i + 2), 16) / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const surface = luminance('--surface')
      return ['--ink', '--muted', '--blue', '--focus'].map((k) => {
        const t = luminance(k)
        return (Math.max(surface, t) + 0.05) / (Math.min(surface, t) + 0.05)
      })
    })
    ratios.forEach((ratio, i) => expect(ratio).toBeGreaterThanOrEqual(i === 3 ? 3 : 4.5))
  }
})
