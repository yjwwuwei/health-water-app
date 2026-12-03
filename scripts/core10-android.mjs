import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect } from '@playwright/test'

export async function observeLaunch(condition, observations, shell, pkg, open, active) {
  const started = performance.now()
  const row = { condition, hostMsSinceAmStart: {}, outcome: 'FAIL' }
  observations.push(row)
  try {
    const page = await open((key) => {
      row.hostMsSinceAmStart[key] = Math.round(performance.now() - started)
    })
    row.outcome = 'PASS'
    return page
  } finally {
    // Only stage codes, counts and elapsed times from the isolated CI guest leave this probe.
    const page = active()
    if (page && !page.isClosed())
      row.page = await page
        .evaluate(() => {
          const el = document.querySelector('[data-boot-stage]')
          const allowed = [
            'shell',
            'open',
            'blocked',
            'upgrade',
            'identity',
            'migration',
            'binding',
            'fence',
            'firstRead',
            'ready',
          ]
          const trace = JSON.parse(el?.dataset.bootTrace ?? '[]')
            .filter((r) => allowed.includes(r.stage) && Number.isSafeInteger(r.ms))
            .map((r) => ({ stage: r.stage, ms: r.ms }))
          return {
            reactMounted: !!el,
            traceSinceMountMs: trace,
            optional: ['ready', 'degraded'].includes(el?.dataset.optional) ? el.dataset.optional : 'pending',
            problem: [
              'quota',
              'abort',
              'version',
              'identity',
              'unreadable',
              'unknown',
              'planProtocol',
              'rhythmProtocol',
            ].includes(el?.dataset.bootProblem)
              ? el.dataset.bootProblem
              : null,
          }
        })
        .catch(() => ({ unavailable: true }))
    try {
      const pid = shell('pidof', pkg)
      assert.match(pid, /^\d+$/)
      const logs = shell('logcat', '--pid=' + pid, '-d', '-t', '300')
      row.process = {
        adbBooted: shell('getprop', 'sys.boot_completed') === '1',
        processAlive: true,
        fatalMarkers: (logs.match(/FATAL EXCEPTION/g) ?? []).length,
        storageMarkers: (logs.match(/IndexedDB|LevelDB/gi) ?? []).length,
      }
    } catch {
      row.process = { unavailable: true }
    }
  }
}

export async function offlineJourney(page, save, directory, sha) {
  const rows = () =>
    page.evaluate(async () => {
      const req = indexedDB.open('health-water-v3')
      const db = await new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      try {
        const get = db.transaction('entities').objectStore('entities').getAll()
        return await new Promise((resolve, reject) => {
          get.onsuccess = () => resolve(get.result)
          get.onerror = () => reject(get.error)
        })
      } finally {
        db.close()
      }
    })
  const initial = await rows(),
    ids = new Set(initial.map((e) => e.id))
  const total = page.locator('.water-total strong')
  const before = Number((await total.innerText()).replaceAll(',', ''))
  for (const [amount, expected] of [
    [100, 100],
    [250, 350],
  ]) {
    await page.getByRole('button', { name: new RegExp('^\\+ ' + amount + ' mL，') }).click()
    await expect(total).toHaveText((before + expected).toLocaleString('en-US'))
  }
  const added = (await rows()).filter((e) => !ids.has(e.id))
  assert.equal(added.length, 2)
  await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
  await expect(total).toHaveText((before + 100).toLocaleString('en-US'))
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await expect(page.getByRole('button', { name: '编辑 100 毫升记录' }).first()).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('region', { name: '离线与恢复' })).toContainText('Android 安装包')
  const bytes = await save(page, 'json', false, 'core10-offline.json')
  const file = JSON.parse(bytes)
  const fields = (e) => ({
    id: e.id,
    amountMl: e.amountMl,
    date: e.date,
    version: e.version,
    deleted: e.deleted,
  })
  const current = (await rows()).filter((e) => !ids.has(e.id)).map(fields)
  assert.deepEqual(
    file.entities
      .filter((e) => !ids.has(e.id))
      .map(fields)
      .sort((a, b) => a.id.localeCompare(b.id)),
    current.sort((a, b) => a.id.localeCompare(b.id)),
  )
  for (const e of current) {
    const prior = added.find((i) => i.id === e.id)
    assert.ok(prior && prior.date === e.date && prior.amountMl === e.amountMl)
    assert.equal(e.deleted, e.amountMl === 250)
    assert.equal(e.version, prior.version + Number(e.deleted))
  }
  await writeFile(
    path.join(directory, 'core10-android-offline.json'),
    JSON.stringify({
      synthetic: true,
      version: file.version,
      bytes: bytes.length,
      sha256: sha(bytes),
      matched: current.length,
      active: 1,
      tombstone: 1,
    }) + '\n',
  )
  await writeFile(path.join(directory, 'core10-offline.json'), bytes)
}
