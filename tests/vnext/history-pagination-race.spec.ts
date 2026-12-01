import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('a second window deletes a first-page entry while the reader tries its retired cursor', async ({
  page,
  context,
}, info) => {
  const day = '2024-05-01'
  await page.goto('./')
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
  await page.evaluate(async (date) => {
    const open = indexedDB.open('health-water-v3')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      const tx = db.transaction(['entities', 'days'], 'readwrite')
      const done = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
      for (let i = 0; i < 400; i++) {
        const at = Date.parse(date + 'T12:00:00Z') + i * 60000
        tx.objectStore('entities').add({
          profile: 'guest',
          id: 'r1-' + String(i).padStart(4, '0'),
          kind: 'entry',
          source: 'manual',
          timeZone: 'UTC',
          date,
          occurredAt: at,
          updatedAt: at,
          version: 1,
          amountMl: 1,
          deleted: false,
        })
      }
      tx.objectStore('days').add({
        key: 'guest|' + date,
        profile: 'guest',
        date,
        entryCount: 400,
        entryTotalMl: 400,
        totalMl: 400,
        goalMl: null,
      })
      await done
    } finally {
      db.close()
    }
  }, day)
  const writer = await context.newPage()
  await writer.goto('./')
  for (const tab of [page, writer]) {
    await tab.getByRole('button', { name: '查看历史 →' }).click()
    await tab.getByLabel('查看日期').fill(day)
    await expect(tab.locator('.query-summary')).toHaveText(
      day + ' · 已加载部分 · 匹配 200 笔 · 筛选小计 200 mL',
    )
  }
  await page.getByRole('checkbox').first().check()
  const summary = page.locator('.query-summary')
  const before = await summary.innerText()
  const more = page.getByRole('button', { name: '继续加载此范围' })
  // Dispatch the retained button's click at the real first-page cursor open, before IndexedDB can deliver it.
  const probe = await more.evaluateHandle((button, day) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Expected the history pagination button')
    const observation = { attempts: 0 }
    const open = IDBIndex.prototype.openCursor
    IDBIndex.prototype.openCursor = function (...args) {
      const request = open.apply(this, args)
      const range = args[0]
      if (
        this.objectStore.name === 'entities' &&
        this.name === 'profile-date' &&
        range instanceof IDBKeyRange &&
        range.lower[1] === day
      ) {
        IDBIndex.prototype.openCursor = open
        observation.attempts++
        button.click()
      }
      return request
    }
    return observation
  }, day)
  await writer.getByRole('button', { name: '删除 1 毫升记录' }).first().click()
  await writer.getByRole('button', { name: '确认删除' }).click()
  await expect(writer.getByText(/合计 399 ml/)).toBeVisible()
  await expect.poll(() => probe.evaluate((s) => s.attempts)).toBe(1)
  await expect(summary).toHaveText(day + ' · 已加载部分 · 匹配 199 笔 · 筛选小计 199 mL')
  const refreshed = await summary.innerText()
  await expect(page.getByRole('button', { name: '批量日期纠错（0）' })).toBeDisabled()
  await more.click()
  await expect(summary).toHaveText(day + ' · 完整范围 · 匹配 399 笔 · 筛选小计 399 mL')
  await expect(more).toHaveCount(0)
  // Each fixture ID has one unique, visible UTC minute. Verify the complete sequence including page boundaries.
  for (let visible = 50; visible < 399; visible += 50)
    await page.getByRole('button', { name: '显示更多匹配记录' }).click()
  const minutes = await page
    .locator('.record-detail span')
    .evaluateAll((spans) => spans.map((span) => span.textContent?.match(/\d\d:\d\d/)?.[0]))
  const expected = Array.from({ length: 399 }, (_, i) =>
    new Date(Date.parse(day + 'T12:00:00Z') + (i + 1) * 60000).toISOString().slice(11, 16),
  )
  expect(minutes).toEqual(expected)
  await writeFile(
    info.outputPath('c06-r1-query.json'),
    JSON.stringify(
      {
        synthetic: true,
        windows: 2,
        before,
        refreshClickAttempts: await probe.evaluate((s) => s.attempts),
        refreshed,
        complete: await summary.innerText(),
        uniqueRecordMinutes: new Set(minutes).size,
        firstMinute: minutes[0],
        lastMinute: minutes.at(-1),
      },
      null,
      2,
    ),
  )
})
