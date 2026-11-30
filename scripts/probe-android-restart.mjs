import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { _android } from 'playwright'
import { expect } from '@playwright/test'

// A bounded comparison on a named synthetic AVD. Start each arm independently.
// Example: node scripts/probe-android-restart.mjs emulator-5582 water-test v3 baseline.apk out/v3.json
const [serial, avd, edition, apk, output] = process.argv.slice(2)
if (!/^emulator-\d+$/.test(serial ?? '') || !avd || !['v3', 'vnext'].includes(edition) || !apk || !output)
  throw new Error('Expected emulator serial, disposable AVD name, v3|vnext, development APK, output JSON')
const pkg = 'com.yjwwuwei.healthwater.dev'
const adb = path.join(
  process.env.ANDROID_HOME,
  'platform-tools',
  process.platform === 'win32' ? 'adb.exe' : 'adb',
)
const call = (...args) =>
  execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8', timeout: 30000 }).trim()
const shell = (...args) => call('shell', ...args)
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
assert.equal(call('emu', 'avd', 'name').split('\n')[0].trim(), avd)
assert.equal(shell('getprop', 'ro.kernel.qemu'), '1')
const previousRadio = shell('settings', 'get', 'global', 'airplane_mode_on')
const report = {
  edition,
  avd,
  startedUtc: new Date().toISOString(),
  apkSha256: sha(await readFile(apk)),
  api: shell('getprop', 'ro.build.version.sdk'),
  webView: shell('dumpsys', 'webviewupdate')
    .split(/\r?\n/)
    .find((line) => line.includes('Current WebView package'))
    ?.trim(),
  status: 'FAIL',
  stage: 'setup',
  observed: {},
  chromium: [],
}
const pids = []
let device
async function start() {
  shell('am', 'start', '-W', '-n', pkg + '/com.yjwwuwei.healthwater.MainActivity')
  const pid = shell('pidof', pkg)
  assert.match(pid, /^\d+$/)
  pids.push(pid)
  const view = await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 30000 })
  assert.equal(view.pkg(), pkg)
  const page = await view.page()
  await expect(page.locator('main')).toBeVisible({ timeout: 15000 })
  assert.equal(await page.evaluate(() => location.origin), 'https://localhost')
  return page
}
const total = async (page) =>
  Number((await page.locator('.water-total strong').innerText({ timeout: 5000 })).replaceAll(',', ''))
const history = async (page) => {
  await page.getByRole('navigation').getByRole('button', { name: '历史' }).click()
  const list = page.locator('.record-list')
  await expect(list).toBeVisible()
  return sha((await list.innerText()).replace(/\s+/g, ' ').trim())
}
// Diagnostics read the authoritative guest rows only after relaunch. No extra
// transaction or delay between the original history check and force-stop.
async function inspect(page) {
  return page.evaluate(async () => {
    const name = 'health-water-v3'
    if (!(await indexedDB.databases()).some((db) => db.name === name)) return { databasePresent: false }
    const result = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const open = indexedDB.open(name)
    open.onupgradeneeded = () => open.transaction.abort()
    const db = await result(open)
    try {
      const tx = db.transaction(['entities', 'meta'], 'readonly')
      const [rows, marker] = await Promise.all([
        result(tx.objectStore('entities').getAll()),
        result(tx.objectStore('meta').get('vnext:identity')),
      ])
      const guest = rows.filter((e) => e.profile === 'guest' && e.kind === 'entry')
      const outside = localStorage.getItem('health-water:identity:' + name)
      return {
        databasePresent: true,
        activeEntries: guest.filter((e) => !e.deleted).length,
        deletedEntries: guest.filter((e) => e.deleted).length,
        insideMarker: Boolean(marker?.value),
        outsideMarker: Boolean(outside),
        markersMatch: Boolean(outside && marker?.value === outside),
      }
    } finally {
      db.close()
    }
  })
}
try {
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  await expect
    .poll(() => /^Active default network: (?:none|null|not set)/im.test(shell('dumpsys', 'connectivity')), {
      timeout: 20000,
    })
    .toBe(true)
  report.stage = 'install'
  call('install', '-r', apk)
  shell('am', 'force-stop', pkg)
  const devices = await _android.devices({ omitDriverInstall: true })
  device = devices.find((entry) => entry.serial() === serial)
  for (const other of devices) if (other !== device) await other.close()
  assert.ok(device)
  report.stage = 'record'
  let page = await start()
  if (edition === 'vnext') await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
  const before = await total(page)
  report.observed.initialMl = before
  const cup = page.getByRole('button', { name: /\+ 250 ml/i }).first()
  // Two acknowledged taps give both editions the same before-stop ledger.
  // The candidate CI smoke independently exercises rapid double-clicks.
  await cup.click()
  await expect.poll(() => total(page)).toBe(before + 250)
  await cup.click()
  await expect.poll(() => total(page)).toBe(before + 500)
  report.observed.afterTwoCupsMl = await total(page)
  report.stage = 'undo'
  await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
  await expect.poll(() => total(page)).toBe(before + 250)
  report.observed.beforeStopMl = await total(page)
  report.observed.historyBefore = await history(page)
  report.stage = 'process-restart'
  shell('am', 'force-stop', pkg)
  page = await start()
  assert.notEqual(pids[0], pids[1])
  report.observed.newProcess = true
  report.observed.noDefaultNetworkAfterRestart = /^Active default network: (?:none|null|not set)/im.test(
    shell('dumpsys', 'connectivity'),
  )
  assert.ok(report.observed.noDefaultNetworkAfterRestart)
  report.observed.recoveryScreen = await page.getByRole('region', { name: '恢复本地账本' }).isVisible()
  report.observed.ledger = await inspect(page)
  report.stage = 'reopened-total'
  report.observed.expectedMl = before + 250
  await expect
    .poll(async () => {
      report.observed.reopenedMl = await total(page)
      return report.observed.reopenedMl
    })
    .toBe(report.observed.expectedMl)
  report.stage = 'reopened-history'
  report.observed.historyAfter = await history(page)
  assert.equal(report.observed.historyAfter, report.observed.historyBefore)
  report.stage = 'complete'
  report.status = 'PASS'
} catch (error) {
  report.errorType = error.name
  console.error(error)
  process.exitCode = 1
} finally {
  try {
    for (const pid of pids) {
      const log = call('logcat', '-d', '--pid=' + pid, '-s', 'chromium:E')
      for (const line of log.split(/\r?\n/)) {
        const match = line.match(
          /Corruption: missing start of fragmented record(?:\(\d+\))?|IndexedDB recovering from a corrupted \(and deleted\) database\./,
        )
        if (match) report.chromium.push({ process: pid === pids[0] ? 'before' : 'after', message: match[0] })
      }
    }
  } catch {
    report.chromiumLogUnavailable = true
  }
  try {
    shell('cmd', 'connectivity', 'airplane-mode', previousRadio === '1' ? 'enable' : 'disable')
  } finally {
    report.finishedUtc = new Date().toISOString()
    await mkdir(path.dirname(output), { recursive: true })
    await writeFile(output, JSON.stringify(report, null, 2) + '\n')
    await device?.close()
  }
  console.log(JSON.stringify(report))
}
