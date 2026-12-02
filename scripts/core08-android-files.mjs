import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { _android } from 'playwright'
import { expect } from '@playwright/test'
import { observeLaunch, offlineJourney } from './core10-android.mjs'
import { deviceControl } from './reminder-control-device.mjs'
import { androidPlans } from './core07-android-plans.mjs'
import { androidWindowHierarchy } from './android-window-hierarchy.mjs'

const [mode, serial, directory, transfer] = process.argv.slice(2)
assert.ok(
  ['source', 'target', 'source-plans', 'target-plans'].includes(mode) &&
    /^emulator-\d+$/.test(serial) &&
    directory &&
    transfer,
)
const prefix = mode.endsWith('-plans') ? 'core07' : 'core08'
const pkg = 'com.yjwwuwei.healthwater.dev'
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { maxBuffer: 8 * 1024 * 1024 })
const shell = (...args) =>
  adb('shell', ...args)
    .toString()
    .trim()
assert.equal(shell('getprop', 'ro.kernel.qemu'), '1')
await mkdir(directory, { recursive: true })
await mkdir(transfer, { recursive: true })
const report = { synthetic: true, mode, api: shell('getprop', 'ro.build.version.sdk'), stages: [], files: [] }
const stage = (name) => {
  report.stages.push(name)
  console.log(prefix.toUpperCase() + ' ' + mode + ' ' + name)
}
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const [device] = (await _android.devices({ omitDriverInstall: true })).filter((d) => d.serial() === serial)
assert.ok(device)
const prevAirplane = shell('settings', 'get', 'global', 'airplane_mode_on')
let activePage
const cohort = mode === 'target-plans' && serial === 'emulator-5586'
const observations = []
async function start(settings = true, condition) {
  if (!condition) return open(settings)
  assert.ok(cohort && observations.length < 3)
  return observeLaunch(
    condition,
    observations,
    shell,
    pkg,
    (mark) => open(settings, mark),
    () => activePage,
  )
}
async function open(settings, mark = () => {}) {
  activePage = undefined
  shell('am', 'start', '-W', '-n', pkg + '/com.yjwwuwei.healthwater.MainActivity')
  mark('activityReturned')
  const pid = shell('pidof', pkg)
  const page = await (
    await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 30000 })
  ).page()
  mark('debugConnected')
  page.setDefaultTimeout(20000)
  activePage = page
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false', { timeout: 20000 })
  await expect(page.getByText('离线 · 本地记录')).toBeVisible()
  mark('ledgerObserved')
  if (settings) await page.getByRole('button', { name: '设置', exact: true }).click()
  return page
}
function nodes() {
  const xml = androidWindowHierarchy(shell, '/sdcard/water-core08-window.xml')
  return [...xml.matchAll(/<node\b[^>]+>/g)].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
  )
}
async function systemNode(match, packagePart = 'documentsui') {
  let result
  await expect
    .poll(
      () => {
        const tree = nodes()
        result = tree.find((n) => n.package?.includes(packagePart) && match(n))
        if (!result)
          report.lastPicker = tree
            .filter((n) => n.package?.includes('documentsui'))
            .map((n) => [
              n['resource-id']?.split('/').pop(),
              n.text?.slice(0, 55),
              n['content-desc']?.slice(0, 40),
            ])
            .filter((row) => row.some(Boolean))
            .slice(0, 65)
        return Boolean(result)
      },
      { timeout: 30000, intervals: [300, 600, 1000] },
    )
    .toBe(true)
  return result
}
function tap(node) {
  const [x, y, right, bottom] = node.bounds.match(/\d+/g).map(Number)
  shell('input', 'tap', String(Math.floor((x + right) / 2)), String(Math.floor((y + bottom) / 2)))
}
async function downloads() {
  const tree = nodes()
  if (
    tree.some((n) => n.text === 'Downloads' && /toolbar|title/.test(n['resource-id'])) ||
    tree.some((n) => n.text === 'Downloads' && n['resource-id']?.endsWith('/breadcrumb_text'))
  )
    return
  const drawer = await systemNode((n) =>
    /Show roots|Open navigation drawer|Show navigation drawer/i.test(n['content-desc']),
  )
  tap(drawer)
  tap(await systemNode((n) => n.text === 'Downloads'))
}
async function save(page, ext, cancel = false, filename) {
  if (ext === 'json') await page.getByRole('button', { name: '导出 JSON 备份', exact: true }).click()
  else {
    await page.getByRole('button', { name: '预览 CSV 导出' }).click()
    await page.getByRole('button', { name: '保存 CSV 文件' }).click()
  }
  await systemNode((n) => n.class === 'android.widget.EditText')
  if (cancel) {
    shell('input', 'keyevent', '4')
    // Some IMEs consume the first Back to hide the keyboard.
    if (nodes().some((n) => n.package?.includes('documentsui') && n.class === 'android.widget.EditText'))
      shell('input', 'keyevent', '4')
    await expect(page.locator('.backup-center [role=status]')).toHaveText('已取消保存')
    return
  }
  await downloads()
  if (filename) {
    assert.equal(filename, 'core10-offline.json')
    tap(await systemNode((n) => n.class === 'android.widget.EditText'))
    shell('input', 'keycombination', '113', '29')
    shell('input', 'text', filename)
    await systemNode((n) => n.class === 'android.widget.EditText' && n.text === filename)
  }
  await writeFile(
    path.join(directory, (filename ? 'core10' : prefix + '-' + mode) + '-system-save-' + ext + '.png'),
    adb('exec-out', 'screencap', '-p'),
  )
  tap(await systemNode((n) => /^(SAVE|Save)$/i.test(n.text) && n.enabled === 'true'))
  await expect(page.locator('.backup-center [role=status]')).toHaveText('系统文件已保存')
  const names = shell('ls', '-1', '/sdcard/Download')
    .split('\n')
    .map((s) => s.trim())
    .filter((n) =>
      filename ? n === filename : /^健康喝水-\d{4}-\d{2}-\d{2}\.(json|csv)$/.test(n) && n.endsWith('.' + ext),
    )
  assert.equal(names.length, 1, 'expected one system-saved ' + ext + ' in Downloads')
  const bytes = adb('exec-out', 'cat', '/sdcard/Download/' + names[0])
  assert.ok(bytes.length > 100)
  report.files.push({
    name: names[0],
    mime: ext === 'json' ? 'application/json' : 'text/csv',
    bytes: bytes.length,
    sha256: sha(bytes),
  })
  return bytes
}
async function openFile(page, name) {
  assert.ok(['core08-ledger.json', 'core07-plans.json'].includes(name))
  adb('push', path.join(transfer, name), '/sdcard/Download/' + name)
  const received = adb('exec-out', 'cat', '/sdcard/Download/' + name)
  assert.deepEqual(received, await readFile(path.join(transfer, name)))
  report.input = { name: name, bytes: received.length, sha256: sha(received) }
  shell(
    'am',
    'broadcast',
    '-a',
    'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
    '-d',
    'file:///sdcard/Download/' + name,
  )
  await page.getByRole('button', { name: '导入 JSON 备份', exact: true }).click()
  await systemNode((n) => n.package.includes('documentsui'))
  await downloads()
  await writeFile(
    path.join(directory, prefix + '-target-system-open.png'),
    adb('exec-out', 'screencap', '-p'),
  )
  tap(await systemNode((n) => n.text === name))
  const dialog = page.getByRole('dialog', { name: '确认导入备份' })
  await expect(dialog).toContainText('SHA-256 完整性校验通过')
  return dialog
}
function ledger(json) {
  const { format, version, profile, scope, schemaVersion, entities, details, cups, restorations } = json
  assert.equal(version, 4)
  assert.equal(profile, 'guest')
  return { format, version, profile, scope, schemaVersion, entities, details, cups, restorations }
}
try {
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  await expect
    .poll(() => /^Active default network: (?:none|null|not set)/im.test(shell('dumpsys', 'connectivity')), {
      timeout: 20000,
    })
    .toBe(true)
  stage('cold-launch-dedicated-guest')
  shell('am', 'force-stop', pkg)
  let page = await start(true, cohort ? 'blank-first-open' : undefined)
  if (cohort) {
    await page.getByRole('button', { name: '预览 CSV 导出' }).click()
    await expect(page.getByRole('dialog')).toContainText('共 0 笔')
    await page.getByRole('button', { name: '取消', exact: true }).click()
    shell('am', 'force-stop', pkg)
    page = await start(true, 'retained-empty-guest')
  }
  if (mode.endsWith('-plans')) {
    await androidPlans({
      mode,
      page,
      start,
      save,
      openFile,
      systemNode,
      tap,
      shell,
      adb,
      pkg,
      directory,
      transfer,
      report,
      stage,
      sha,
    })
  } else if (mode === 'source') {
    stage('cancel-create-document')
    await save(page, 'json', true)
    stage('save-json-and-read-external-file')
    const bytes = await save(page, 'json')
    assert.ok(ledger(JSON.parse(bytes)).entities.length > 1)
    await writeFile(path.join(transfer, 'core08-ledger.json'), bytes)
    stage('save-csv-and-read-external-file')
    const csv = await save(page, 'csv')
    assert.match(csv.toString(), /记录 ID/)
    assert.match(csv.toString(), /日常马克杯/)
  } else {
    const parent = JSON.parse(await readFile(path.join(transfer, 'core08-ledger.json'), 'utf8'))
    stage('independent-empty-guest')
    await page.getByRole('button', { name: '预览 CSV 导出' }).click()
    await expect(page.getByRole('dialog')).toContainText('共 0 笔')
    await page.getByRole('button', { name: '取消', exact: true }).click()
    stage('pick-system-document')
    const dialog = await openFile(page, 'core08-ledger.json')
    await writeFile(path.join(directory, 'core08-android-preview.png'), adb('exec-out', 'screencap', '-p'))
    await dialog.getByRole('button', { name: '确认导入', exact: true }).click()
    await expect(page.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
    stage('offline-force-stop-reopen-and-reexport')
    shell('am', 'force-stop', pkg)
    page = await start()
    await expect(page.getByRole('button', { name: '预览撤回导入' })).toBeVisible()
    const result = JSON.parse(await save(page, 'json'))
    assert.deepEqual(ledger(result), ledger(parent))
    report.compared = {
      entities: result.entities.length,
      details: result.details.length,
      cups: result.cups.length,
      links: result.restorations?.length ?? 0,
      goals: result.entities.filter((e) => e.kind === 'goal').length,
      tombstones: result.entities.filter((e) => e.deleted).length,
    }
  }
  if (mode === 'target-plans' && process.env.GITHUB_ACTIONS === 'true')
    await deviceControl({
      serial,
      start,
      shell,
      adb,
      pkg,
      directory,
      systemNode,
      tap,
      downloads,
      stage,
      report,
      sha,
    })
  if (cohort) {
    shell('am', 'force-stop', pkg)
    page = await start(false, 'retained-imported-ledger')
    await offlineJourney(page, save, directory, sha)
  }
  delete report.lastPicker
  report.status = 'PASS'
} catch (error) {
  report.status = 'FAIL'
  // Synthetic CI only. Capture the foreground package/activity and application error independently of UIAutomator.
  report.focus = shell('dumpsys', 'window', 'windows')
    .split('\n')
    .filter((l) => l.includes('mCurrentFocus'))
    .map((l) => l.match(/[a-z][a-z0-9._]+\/[.A-Za-z0-9_$]+/)?.[0] ?? 'unavailable')
  if (activePage && !activePage.isClosed())
    report.appStatus = await activePage
      .locator('.backup-center [role=alert], .backup-center [role=status], .reminder-control > [role=status]')
      .allTextContents()
      .catch(() => [])
  await writeFile(
    path.join(directory, prefix + '-' + mode + '-failure.png'),
    adb('exec-out', 'screencap', '-p'),
  )
  report.error = String(error).slice(0, 500)
  throw error
} finally {
  try {
    shell('cmd', 'connectivity', 'airplane-mode', prevAirplane === '1' ? 'enable' : 'disable')
  } finally {
    if (cohort)
      await writeFile(
        path.join(directory, 'core10-android-startup.json'),
        JSON.stringify(
          {
            planned: 3,
            api: report.api,
            conditions: ['blank-first-open', 'retained-empty-guest', 'retained-imported-ledger'],
            additionalLaunches: 'Only existing CORE07 and reminder regression launches outside this cohort',
            observations,
            status: report.status,
          },
          null,
          2,
        ) + '\n',
      )
    await device.close()
    await writeFile(
      path.join(directory, prefix + '-android-' + mode + '.json'),
      JSON.stringify(report, null, 2) + '\n',
    )
  }
}
