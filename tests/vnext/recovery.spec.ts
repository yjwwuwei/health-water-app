import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
test('history distinguishes reversing an edit from restoring a deleted record', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('250')
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await page.getByRole('button', { name: '编辑 250 毫升记录' }).click()
  await page.getByLabel('饮水量（ml）').fill('320')
  await page.getByRole('button', { name: '确认保存' }).click()
  await expect(page.getByRole('button', { name: '编辑 320 毫升记录' })).toBeVisible()
  await page.getByRole('button', { name: '撤销本次编辑' }).click()
  await page.getByRole('button', { name: '删除 250 毫升记录' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /确认删除/ })
    .click()
  await expect(page.locator('.record-list li')).toHaveCount(0)
  await page.getByRole('button', { name: '恢复为新记录' }).click()
  await expect(page.locator('.record-list li')).toHaveCount(1)
  await expect(page.locator('.record-detail')).toContainText('日常马克杯')
})

test('offers a checked backup merge when an existing local ledger loses its identity', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
  await expect(page.locator('.water-total strong')).toHaveText('250')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON 备份', exact: true }).click()
  const file = await (await event).path()
  const bytes = await readFile(file!)
  const backup = JSON.parse(bytes.toString())
  expect(backup.version).toBe(4)
  await page.evaluate(async () => {
    const open = indexedDB.open('health-water-v3')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const tx = db.transaction('meta', 'readwrite')
    tx.objectStore('meta').delete('vnext:identity')
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    db.close()
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('账本标识')
  const partialDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出当前可读账本' }).click()
  const partial = await partialDownload
  expect(partial.suggestedFilename()).toContain('待核对')
  expect(JSON.parse(await readFile((await partial.path())!, 'utf8')).entities).toEqual(backup.entities)
  await expect(page.getByText(/来源和完整性待核对/)).toBeVisible()
  const chooser = page.getByLabel('选择 v4 恢复备份')
  await chooser.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...backup, sha256: 'bad' })),
  })
  await expect(page.getByText('备份完整性校验失败')).toBeVisible()
  await chooser.setInputFiles({ name: 'valid.json', mimeType: 'application/json', buffer: bytes })
  await page.getByRole('button', { name: '取消恢复' }).click()
  await expect(page.getByRole('button', { name: '确认合并并重新打开' })).toHaveCount(0)
  await chooser.setInputFiles({ name: 'valid.json', mimeType: 'application/json', buffer: bytes })
  await page.getByRole('button', { name: '确认合并并重新打开' }).click()
  await expect(page.locator('.water-total strong')).toHaveText('250')
  await expect(page.locator('.timeline li')).toHaveCount(1)
})
