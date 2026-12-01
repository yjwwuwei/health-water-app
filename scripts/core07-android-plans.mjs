import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect } from '@playwright/test'

// Runs only on CI-owned, offline emulator disks. The caller verifies the device and app identity.
export async function androidPlans({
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
}) {
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const overview = (p) => p.locator('.daily-overview')
  const center = (p) => p.getByRole('region', { name: '我的计划' })
  const file = path.join(transfer, 'core07-plans.json'),
    daysFile = path.join(transfer, 'core07-source-days.json')
  async function configure(date, mode) {
    await center(page).getByLabel('计划模式').selectOption(mode)
    await center(page).getByLabel('生效日期').fill(date)
    if (mode === 'target') await center(page).getByLabel('目标（ml）').fill('550')
    if (mode === 'medical') {
      await center(page).getByLabel('统计口径').selectOption('known')
      await center(page).getByLabel('数值含义').selectOption('limit')
      await center(page).getByLabel('自填医嘱数值（可空，mL）').fill('350')
    }
    await button(page, '预览计划').click()
    await expect(page.getByRole('dialog', { name: '确认计划变更' })).toContainText(date)
    if (mode === 'medical') await expect(page.getByRole('dialog')).toContainText('现在先暂停普通提醒')
    await button(page, '确认保存计划').click()
    await expect(center(page).getByRole('status')).toHaveText('计划已保存')
  }
  const bridge = (p) => p.evaluate(() => window.Capacitor.nativePromise('WaterReminders', 'status', {}))
  async function onDeviceDays(dates) {
    const rows = []
    const auto = shell('settings', 'get', 'global', 'auto_time'),
      epoch = Number(shell('date', '+%s')),
      wall = Date.now()
    assert.ok(Number.isSafeInteger(epoch) && epoch > 0)
    shell('settings', 'put', 'global', 'auto_time', '0')
    try {
      for (const date of dates) {
        // AOSP alarm service uses UTC epoch milliseconds. Check the OS date, then cold-launch.
        const noon = Date.parse(date + 'T12:00:00Z')
        shell('su', '0', 'cmd', 'alarm', 'set-time', String(noon))
        assert.equal(shell('date', '+%F'), date, 'OS calendar did not advance to the requested day')
        shell('am', 'force-stop', pkg)
        page = await start(false)
        const home = overview(page)
        rows.push({
          date,
          total: await home.locator('.water-total strong').innerText(),
          policy: await home.locator('.daily-figures > p').first().innerText(),
          ring: await home.locator('.daily-ring b').allTextContents(),
        })
      }
      if (mode === 'target-plans') {
        await page.getByRole('button', { name: /^\+ 250 mL，日常马克杯/ }).click()
        await expect(overview(page)).toContainText('医嘱记录 · 上限 350 mL · 计入 250 mL')
        await expect(overview(page).locator('.daily-ring b')).toHaveCount(0)
        shell('am', 'force-stop', pkg)
        page = await start(false)
        await expect(overview(page)).toContainText('上限 350 mL · 计入 250 mL')
        report.coldMedical = await bridge(page)
        assert.equal(report.coldMedical.pendingAlarm, false)
        await writeFile(
          path.join(directory, 'core07-android-medical-offline.png'),
          adb('exec-out', 'screencap', '-p'),
        )
      }
    } finally {
      shell('su', '0', 'cmd', 'alarm', 'set-time', String(epoch * 1000 + Date.now() - wall))
      shell('settings', 'put', 'global', 'auto_time', auto === '0' ? '0' : '1')
    }
    return rows
  }
  if (mode === 'source-plans') {
    stage('save-future-target-pause-and-medical-limit')
    const tomorrow = await center(page).getByLabel('生效日期').inputValue()
    const shift = (n) =>
      new Date(Date.parse(tomorrow + 'T12:00:00Z') + 86400000 * n).toISOString().slice(0, 10)
    const dates = [shift(-1), shift(1), shift(2), shift(3)]
    await configure(dates[1], 'target')
    await configure(dates[2], 'paused')
    await configure(dates[3], 'medical')
    // Preserve the previously verified v4 under a distinct filename on this dedicated source disk.
    const previous = JSON.parse(await readFile(path.join(directory, 'core08-android-source.json'), 'utf8'))
      .files[0]
    assert.match(previous.name, /^健康喝水-\d{4}-\d{2}-\d{2}\.json$/)
    assert.equal(sha(adb('exec-out', 'cat', '/sdcard/Download/' + previous.name)), previous.sha256)
    shell('mv', '/sdcard/Download/' + previous.name, '/sdcard/Download/core08-original-export.json')
    const bytes = await save(page, 'json')
    const data = JSON.parse(bytes)
    assert.equal(data.version, 5)
    assert.equal(data.planRevisions.length, 3)
    await writeFile(file, bytes)
    stage('cold-open-on-real-offline-android-calendar-days')
    const days = await onDeviceDays(dates)
    assert.match(days[1].policy, /白水目标 550 mL/)
    assert.match(days[2].policy, /目标暂停/)
    assert.match(days[3].policy, /上限 350 mL/)
    assert.deepEqual(days[3].ring, [])
    await writeFile(daysFile, JSON.stringify(days))
    report.days = days
  } else {
    stage('empty-independent-guest-enables-system-alarm')
    await expect(center(page)).toContainText('尚未设置计划')
    await button(page, '预览 CSV 导出').click()
    await expect(page.getByRole('dialog')).toContainText('共 0 笔')
    await button(page, '取消').click()
    assert.equal((await bridge(page)).runtimeGranted, false)
    await page.getByRole('checkbox', { name: '开启饮水提醒' }).click()
    tap(
      await systemNode((n) => n['resource-id']?.endsWith('/permission_allow_button'), 'permissioncontroller'),
    )
    await expect(page.getByText(/下次预计/)).toBeVisible()
    report.before = await bridge(page)
    assert.ok(
      report.before.enabled &&
        report.before.runtimeGranted &&
        report.before.pendingAlarm &&
        report.before.nextAt > 0,
    )
    stage('pick-external-v5-and-confirm-native-cancellation')
    const bytes = await readFile(file),
      parent = JSON.parse(bytes)
    const dialog = await openFile(page, 'core07-plans.json')
    await expect(dialog).toContainText('现在先暂停普通提醒')
    await writeFile(
      path.join(directory, 'core07-android-file-preview.png'),
      adb('exec-out', 'screencap', '-p'),
    )
    await dialog.getByRole('button', { name: '确认导入', exact: true }).click()
    await expect(page.locator('.backup-center [role=status]')).toContainText('已保存本机恢复点')
    report.after = await bridge(page)
    assert.equal(report.after.runtimeGranted, true)
    assert.equal(report.after.enabled, false)
    assert.equal(report.after.pendingAlarm, false)
    assert.equal(report.after.nextAt, 0)
    assert.deepEqual(report.after.config, { ...report.before.config, enabled: false })
    const prefs = shell('run-as', pkg, 'cat', 'shared_prefs/water-reminders-v3.xml')
    assert.match(prefs, /<boolean name="enabled" value="false"/)
    shell('am', 'force-stop', pkg)
    page = await start()
    const recovered = JSON.parse(await save(page, 'json'))
    for (const k of ['entities', 'cups', 'details', 'restorations', 'planRevisions'])
      assert.deepEqual(recovered[k], parent[k])
    stage('compare-daily-policies-after-offline-process-restarts')
    const expected = JSON.parse(await readFile(daysFile, 'utf8'))
    report.days = await onDeviceDays(expected.map((d) => d.date))
    assert.deepEqual(report.days, expected)
  }
}
