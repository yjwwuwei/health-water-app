import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { _android } from 'playwright'
import { expect } from '@playwright/test'
import { deviceRhythm } from './reminder-rhythm-device.mjs'
import { androidWindowHierarchy } from './android-window-hierarchy.mjs'

const [scenario, serial, directory] = process.argv.slice(2)
assert.ok(['fresh', 'saved'].includes(scenario) && /^emulator-\d+$/.test(serial) && directory)
const pkg = 'com.yjwwuwei.healthwater.dev'
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { maxBuffer: 8 * 1024 * 1024 })
const shell = (...args) =>
  adb('shell', ...args)
    .toString()
    .trim()
assert.equal(shell('getprop', 'ro.kernel.qemu'), '1')
await mkdir(directory, { recursive: true })
const [device] = (await _android.devices({ omitDriverInstall: true })).filter((d) => d.serial() === serial)
assert.ok(device)
const report = {
  synthetic: true,
  scenario,
  api: shell('getprop', 'ro.build.version.sdk'),
  stages: [],
  launches: [],
}
const stage = (name) => {
  report.stages.push(name)
  console.log('CORE-02 ' + name)
}
const originalMode = shell('settings', 'get', 'global', 'airplane_mode_on')
async function launch() {
  const start = Date.now()
  const timing = {}
  report.launches.push(timing)
  shell('am', 'force-stop', pkg)
  shell('am', 'start', '-W', '-n', pkg + '/com.yjwwuwei.healthwater.MainActivity')
  const pid = shell('pidof', pkg)
  const page = await (
    await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 30000 })
  ).page()
  timing.webViewMs = Date.now() - start
  const deviceTimeout = 18000
  page.setDefaultTimeout(deviceTimeout)
  const overview = page.locator('.daily-overview')
  try {
    // Connecting to the WebView does not finish the first ledger read. Playwright's
    // assertion timeout is independent of page.setDefaultTimeout.
    await expect(overview).toHaveAttribute('aria-busy', 'false', { timeout: deviceTimeout })
  } catch (error) {
    timing.elapsedMs = Date.now() - start
    timing.overviewBusy = await overview
      .first()
      .getAttribute('aria-busy', { timeout: 1000 })
      .catch(() => null)
    timing.recoveryVisible = await page.getByRole('region', { name: '恢复本地账本' }).isVisible()
    throw error
  }
  timing.ledgerReadyMs = Date.now() - start
  await expect(page.getByText('离线 · 本地记录')).toBeVisible()
  return page
}
function permission() {
  const runtime = shell('dumpsys', 'package', pkg).match(
    /android\.permission\.POST_NOTIFICATIONS: granted=(true|false), flags=\[([^\]]*)\]/,
  )
  assert.ok(runtime, 'Missing runtime permission entry')
  return { granted: runtime[1] === 'true', userSet: runtime[2].includes('USER_SET') }
}
async function chooseSystemPermission(choice) {
  assert.ok(['allow', 'deny'].includes(choice))
  let bounds
  await expect
    .poll(
      () => {
        const xml = androidWindowHierarchy(shell, '/sdcard/core02-permission.xml')
        const nodes = xml.match(/<node\b[^>]+>/g) ?? []
        const button = nodes.find(
          (n) =>
            /package="[^"]*permissioncontroller"/.test(n) &&
            n.includes(':id/permission_' + choice + '_button"'),
        )
        bounds = button?.match(/bounds="(\[[\d,]+\]\[[\d,]+\])"/)?.[1]
        return Boolean(bounds)
      },
      { timeout: 25000, intervals: [300, 600] },
    )
    .toBe(true)
  await writeFile(
    path.join(directory, 'core02-android-permission-' + choice + '.png'),
    adb('exec-out', 'screencap', '-p'),
  )
  const [x, y, right, bottom] = bounds.match(/\d+/g).map(Number)
  shell('input', 'tap', String(Math.floor((x + right) / 2)), String(Math.floor((y + bottom) / 2)))
}
async function scrollToSkip(page) {
  const skip = page.getByRole('button', { name: '直接开始记录' })
  const size = shell('wm', 'size').match(/(\d+)x(\d+)\s*$/)
  assert.ok(size, 'Cannot read the synthetic display size')
  const x = Math.round(Number(size[1]) / 2),
    height = Number(size[2])
  report.skipViewport = []
  // CDP's automatic scroll on some mobile WebViews repeatedly leaves the button outside the viewport.
  // Swipe the actual Android screen, then require a successful page hit-test before the normal click.
  await expect
    .poll(
      async () => {
        const sample = await skip.evaluate((button) => {
          const rect = button.getBoundingClientRect(),
            x = rect.left + rect.width / 2,
            y = rect.top + rect.height / 2
          const h = window.visualViewport?.height ?? innerHeight
          return {
            y: Math.round(y),
            height: Math.round(h),
            scroll: Math.round(scrollY),
            hit: y > 0 && y < h && button.contains(document.elementFromPoint(x, y)),
          }
        })
        report.skipViewport.push(sample)
        if (sample.hit) return true
        const direction = sample.y > sample.height / 2 ? 1 : -1
        shell(
          'input',
          'swipe',
          String(x),
          String(Math.round(height * 0.55)),
          String(x),
          String(Math.round(height * (0.55 - 0.25 * direction))),
          '450',
        )
        return false
      },
      { timeout: 18000, intervals: [300, 500] },
    )
    .toBe(true)
  await expect(skip).toBeInViewport()
  await writeFile(path.join(directory, 'core02-android-skip-in-view.png'), adb('exec-out', 'screencap', '-p'))
  await skip.click()
}
async function openSettings(page) {
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '重新查看入门设置' }).click()
}
try {
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  let page = await launch()
  if (scenario === 'fresh') {
    stage('first-launch-offline-no-runtime-prompt')
    await expect(page.getByRole('button', { name: '设置我的习惯' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ })).toBeVisible()
    report.before = permission()
    assert.deepEqual(report.before, { granted: false, userSet: false })
    await writeFile(path.join(directory, 'core02-android-home.png'), adb('exec-out', 'screencap', '-p'))
    await scrollToSkip(page)
    await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
    page = await launch()
    await expect(page.locator('.water-total strong')).toHaveText('0')
    await expect(page.getByRole('button', { name: '设置我的计划 →' })).toBeVisible()
    await page.getByRole('button', { name: '状态与暂停 →' }).click()
    const controls = page.getByRole('dialog', { name: '提醒控制中心' })
    await expect(controls).toContainText('尚未授权')
    await expect(controls).toContainText('渠道尚未创建')
    assert.deepEqual(permission(), report.before)
    await controls.getByRole('button', { name: '关闭对话框' }).click()
    await openSettings(page)
    await page.getByRole('button', { name: '跳过选杯' }).click()
    await page.getByRole('button', { name: '跳过目标' }).click()
    report.beforeExplicitEnable = permission()
    assert.deepEqual(report.beforeExplicitEnable, report.before)
    stage('explicit-enable-system-permission-denied')
    await page.getByRole('button', { name: '开启提醒', exact: true }).click()
    await chooseSystemPermission('deny')
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('通知权限未开启')
    report.after = permission()
    assert.deepEqual(report.after, { granted: false, userSet: true })
    await page.getByRole('button', { name: '完成入门设置' }).click()
    await expect(page.getByRole('checkbox', { name: '开启饮水提醒' })).not.toBeChecked()
    page = await launch()
    await expect(page.locator('.water-total strong')).toHaveText('0')
    await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
    await page.getByRole('button', { name: '状态与暂停 →' }).click()
    await expect(page.getByRole('dialog', { name: '提醒控制中心' })).toContainText('未获准（已申请）')
    assert.deepEqual(permission(), report.after)
    stage('skipped-and-denied-remain-off-after-force-stop')
  } else {
    stage('voluntary-custom-cup-on-imported-guest')
    assert.deepEqual(permission(), { granted: false, userSet: true })
    const before = await page.locator('.water-total strong').innerText()
    await openSettings(page)
    await page.getByLabel('常用杯选择').selectOption('custom')
    await page.getByLabel('杯子名称').fill('设备验收杯')
    await page.getByLabel('杯子容量（mL）').fill('303')
    await page.getByRole('button', { name: '保存常用杯' }).click()
    await expect(page.getByRole('dialog', { name: '设置个人目标' })).toBeVisible()
    page = await launch()
    await expect(page.getByRole('button', { name: '设置我的习惯' })).toHaveCount(0)
    const saved = page.getByRole('button', { name: /^\+ 303 mL，设备验收杯/ })
    await expect(saved).toHaveCount(1)
    await expect(page.locator('.water-total strong')).toHaveText(before)
    await saved.click()
    await expect(page.locator('.water-total strong')).toHaveText(
      (Number(before.replaceAll(',', '')) + 303).toLocaleString('en-US'),
    )
    await page.getByRole('button', { name: '撤销刚才那一笔' }).click()
    await expect(page.locator('.water-total strong')).toHaveText(before)
    await openSettings(page)
    await expect(page.getByRole('dialog', { name: '设置个人目标' })).toBeVisible()
    report.preservedTotal = before
    report.savedCupMl = 303
    stage('saved-cup-survives-restart-record-and-targeted-undo')
    await page.getByRole('button', { name: '跳过目标' }).click()
    await page.getByRole('button', { name: '开启提醒', exact: true }).click()
    await chooseSystemPermission('allow')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: '开启饮水提醒' })).toBeChecked()
    await expect(page.getByText(/下次预计/)).toBeVisible()
    report.allowed = permission()
    assert.deepEqual(report.allowed, { granted: true, userSet: true })
    const schedule = () => {
      const prefs = shell('run-as', pkg, 'cat', 'shared_prefs/water-reminders-v3.xml')
      assert.ok(prefs.includes('<boolean name="enabled" value="true"'))
      const next = Number(prefs.match(/<long name="nextAt" value="(\d+)"/)?.[1])
      assert.ok(next > 0)
      return next
    }
    report.nativeNextAt = schedule()
    page = await launch()
    await expect(page.getByText(/下次预计/)).toBeVisible()
    await openSettings(page)
    await page.getByRole('button', { name: '跳过选杯' }).click()
    await page.getByRole('button', { name: '跳过目标' }).click()
    await expect(page.getByRole('dialog')).toContainText('已保存原有提醒偏好')
    await page.getByRole('button', { name: '完成入门设置' }).click()
    await expect(page.getByRole('checkbox', { name: '开启饮水提醒' })).toBeChecked()
    assert.equal(schedule(), report.nativeNextAt)
    stage('system-grant-scheduled-and-voluntary-revisit-keeps-native-alarm')
    if (process.env.GITHUB_ACTIONS === 'true')
      await deviceRhythm({ page, launch, serial, directory, pkg, shell, adb })
  }
  report.status = 'PASS'
} catch (error) {
  report.status = 'FAIL'
  report.error = String(error).split('\n')[0].slice(0, 300)
  throw error
} finally {
  try {
    shell('cmd', 'connectivity', 'airplane-mode', originalMode === '1' ? 'enable' : 'disable')
  } finally {
    await device.close()
    await writeFile(
      path.join(directory, 'core02-android-' + scenario + '.json'),
      JSON.stringify(report, null, 2) + '\n',
    )
  }
}
