import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { _android } from 'playwright'
import { expect } from '@playwright/test'
import { historyDeviceJourney } from './core06-device-journey.ts'

const [serial, dir, previousApk, currentApk, baselineApk] = process.argv.slice(2)
if (!/^emulator-\d+$/.test(serial ?? '') || !dir || Boolean(previousApk) !== Boolean(currentApk))
  throw new Error(
    'Usage: node scripts/smoke-android.mjs <test-emulator> <evidence-dir> [v3-dev.apk vnext-dev.apk]',
  )
const pkg = 'com.yjwwuwei.healthwater.dev'
const adb = path.join(
  process.env.ANDROID_HOME,
  'platform-tools',
  process.platform === 'win32' ? 'adb.exe' : 'adb',
)
const shell = (...args) => execFileSync(adb, ['-s', serial, 'shell', ...args], { encoding: 'utf8' }).trim()
assert.equal(shell('getprop', 'ro.kernel.qemu'), '1')
await mkdir(dir, { recursive: true })
const originalMode = shell('settings', 'get', 'global', 'airplane_mode_on')
const report = {
  serial,
  api: shell('getprop', 'ro.build.version.sdk'),
  package: pkg,
  origin: '',
  scenarios: [],
}
let device
async function start(vnext = true) {
  shell('am', 'start', '-W', '-n', pkg + '/com.yjwwuwei.healthwater.MainActivity')
  if (!device) {
    const devices = await _android.devices({ omitDriverInstall: true })
    device = devices.find((d) => d.serial() === serial)
    for (const other of devices) if (other !== device) await other.close()
    assert.ok(device, 'Expected a test emulator')
  }
  const pid = shell('pidof', pkg)
  assert.match(pid, /^\d+$/)
  // A package match alone can return the WebView from before the force-stop.
  const webView = await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 30000 })
  assert.equal(webView.pkg(), pkg)
  const page = await webView.page()
  page.setDefaultTimeout(15000)
  if (vnext) await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
  else await expect(page.locator('.hero .water-total')).toBeVisible()
  report.origin = await page.evaluate(() => location.origin)
  assert.equal(report.origin, 'https://localhost')
  return page
}
const total = async (page) =>
  Number((await page.locator('.water-total strong').innerText()).replaceAll(',', ''))
const facts = (page) =>
  page.evaluate(async () => {
    const request = indexedDB.open('health-water-v3')
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const tx = db.transaction(['entities', 'outbox', 'backups'], 'readonly')
      return await Promise.all(
        ['entities', 'outbox', 'backups'].map(
          (name) =>
            new Promise((resolve, reject) => {
              const rows = tx.objectStore(name).getAll()
              rows.onsuccess = () => resolve(rows.result)
              rows.onerror = () => reject(rows.error)
            }),
        ),
      )
    } finally {
      db.close()
    }
  })
const install = (apk) => execFileSync(adb, ['-s', serial, 'install', '-r', apk], { stdio: 'inherit' })
try {
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  assert.equal(shell('settings', 'get', 'global', 'airplane_mode_on'), '1')
  await expect
    .poll(() => /^Active default network: (?:none|null|not set)/im.test(shell('dumpsys', 'connectivity')), {
      timeout: 20000,
    })
    .toBe(true)
  shell('am', 'force-stop', pkg)
  let previousFacts
  const readReminder = (p) => p.evaluate(() => window.Capacitor.nativePromise('WaterReminders', 'status', {}))
  if (baselineApk) {
    install(baselineApk)
    shell('pm', 'grant', pkg, 'android.permission.POST_NOTIFICATIONS')
    const old = await start(false)
    await old.evaluate(() =>
      window.Capacitor.nativePromise('WaterReminders', 'configure', {
        enabled: true,
        start: '10:15',
        end: '20:45',
        intervalMinutes: 120,
        profile: 'guest',
        goalMetDay: '',
      }),
    )
    const status = await readReminder(old)
    assert.ok(status.enabled && status.pendingAlarm && status.nextAt > 0)
    report.legacyReminder = status.config
    shell('am', 'force-stop', pkg)
  }
  if (previousApk) {
    install(previousApk)
    const v3 = await start(false)
    const initialRows = (await facts(v3))[0].length
    await v3.getByRole('button', { name: /\+ 250 ml/i }).click()
    await expect.poll(async () => (await facts(v3))[0].length).toBe(initialRows + 1)
    previousFacts = await facts(v3)
    shell('am', 'force-stop', pkg)
    install(currentApk)
  }
  let page = await start()
  if (baselineApk) {
    await expect
      .poll(async () => {
        const s = await readReminder(page)
        return (
          s.enabled &&
          s.pendingAlarm &&
          s.config.start === '10:15' &&
          s.config.end === '20:45' &&
          s.config.intervalMinutes === 120
        )
      })
      .toBe(true)
    report.upgradedReminder = (await readReminder(page)).config
    report.scenarios.push('pre-rhythm development binary native-only settings survived both package upgrades')
  }
  if (previousFacts) {
    assert.deepEqual(await facts(page), previousFacts)
    report.scenarios.push('in-place v3 debug APK upgrade preserves every entity, outbox row and backup')
    report.preUpgradeCounts = previousFacts.map((rows) => rows.length)
  }
  const before = await total(page)
  const cup = page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ })
  await cup.dblclick({ delay: 25 })
  await expect.poll(() => total(page)).toBe(before + 500)
  await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
  await expect.poll(() => total(page)).toBe(before + 250)
  await page.getByRole('button', { name: '查看历史 →' }).click()
  const history = await page.locator('.record-list').innerText()
  assert.ok(history.includes('日常马克杯'))
  report.scenarios.push('offline independent cups + targeted undo + history')
  shell('am', 'force-stop', pkg)
  page = await start()
  await expect.poll(() => total(page)).toBe(before + 250)
  await expect(page.getByText('离线 · 本地记录')).toBeVisible()
  const screenshot = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 16 * 1024 * 1024,
  })
  assert.equal(screenshot.subarray(1, 4).toString(), 'PNG')
  await writeFile(path.join(dir, 'android-home.png'), screenshot)
  await page.getByRole('button', { name: '查看历史 →' }).click()
  await expect(page.locator('.record-list')).toHaveText(history.replace(/\s+/g, ' '), { useInnerText: true })
  report.scenarios.push('offline Android process restart preserves amount and history')
  report.core06 = await historyDeviceJourney(
    page,
    async () => {
      shell('am', 'force-stop', pkg)
      return start()
    },
    async (stage) => {
      const png = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], {
        maxBuffer: 16 * 1024 * 1024,
      })
      assert.equal(png.subarray(1, 4).toString(), 'PNG')
      await writeFile(path.join(dir, 'core06-' + stage + '.png'), png)
    },
  )
  report.scenarios.push(
    'CORE-06 offline search, cross-day save and undo, date shift, process restart and snapshot restore',
  )
  report.status = 'PASS'
  console.log(JSON.stringify(report))
} catch (error) {
  report.error = String(error)
  throw error
} finally {
  try {
    await expect
      .poll(
        () => {
          try {
            return shell('getprop', 'sys.boot_completed')
          } catch {
            return ''
          }
        },
        { timeout: 20000 },
      )
      .toBe('1')
    shell('cmd', 'connectivity', 'airplane-mode', originalMode === '1' ? 'enable' : 'disable')
  } finally {
    try {
      await device?.close()
    } finally {
      await writeFile(
        path.join(dir, 'android-smoke.json'),
        JSON.stringify({ ...report, status: report.status ?? 'FAIL' }, null, 2) + '\n',
      )
    }
  }
}
