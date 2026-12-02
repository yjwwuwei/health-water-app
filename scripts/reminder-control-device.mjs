import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect } from '@playwright/test'

// Last scenario on the dedicated, offline CORE-07 target disk, after its original assertions.
export async function deviceControl({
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
}) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true')
  assert.equal(serial, 'emulator-5586')
  assert.equal(pkg, 'com.yjwwuwei.healthwater.dev')
  assert.equal(shell('getprop', 'ro.build.version.sdk'), '36')
  const permission = 'android.permission.POST_NOTIFICATIONS'
  shell('pm', 'revoke', pkg, permission)
  shell('pm', 'clear-permission-flags', pkg, permission, 'user-set', 'user-fixed')
  shell('am', 'force-stop', pkg)
  const page = await start()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '提醒控制中心' })
  const read = () => page.evaluate(() => window.Capacitor.nativePromise('WaterReminders', 'status', {}))
  const screenshot = async (name) =>
    writeFile(path.join(directory, name + '.png'), adb('exec-out', 'screencap', '-p'))
  await button('查看提醒状态与暂停').click()
  await expect(dialog).toContainText('普通提醒受保护')
  await expect(dialog.getByRole('button', { name: '申请通知权限' })).toBeEnabled()
  const original = await read()
  assert.equal(original.runtimeGranted, false)
  assert.equal(original.diagnostics.appSwitch, 'blocked')
  assert.equal(original.enabled, false)
  stage('ctl-explicit-grant-with-medical-hold')
  await button('申请通知权限').click()
  tap(await systemNode((n) => n['resource-id']?.endsWith('/permission_allow_button'), 'permissioncontroller'))
  await expect(dialog.getByText('已授权', { exact: true })).toBeVisible()
  await button('今日不再提醒').click()
  await button('确认控制').click()
  await expect(dialog).toContainText('原生控制已确认')
  const midnight = await page.evaluate(() => {
    const end = new Date()
    end.setHours(24, 0, 0, 0)
    return end.getTime()
  })
  assert.equal((await read()).history.pausedUntil, midnight)
  await button('提前恢复').click()
  await button('确认控制').click()
  await expect.poll(async () => (await read()).history.pausedUntil).toBe(0)
  await button('暂停 1 小时').click()
  await button('确认控制').click()
  await expect(dialog).toContainText('原生控制已确认')
  const before = await read()
  await button('发送测试通知').click()
  await expect(dialog).toContainText('测试通知已提交系统')
  await expect.poll(async () => (await read()).diagnostics.test).toBe('visible')
  shell('cmd', 'statusbar', 'expand-notifications')
  await systemNode((n) => n.text === '提醒通道测试', 'systemui')
  await screenshot('control-api36-test-notification')
  shell('cmd', 'statusbar', 'collapse')
  await button('我看到了').click()
  await expect(dialog).toContainText('本机反馈：我看到了')
  await button('发送测试通知').click()
  await expect(dialog).toContainText('一分钟内已测试过')
  const posted = await read()
  assert.equal(posted.enabled, false)
  assert.equal(posted.nextAt, 0)
  assert.equal(posted.history.count, before.history.count)
  assert.equal(posted.control.revision, before.control.revision)
  assert.ok(Math.abs(posted.history.pausedUntil - before.history.pausedUntil) < 1500)
  report.control = {
    api: 36,
    permission: 'granted',
    testActive: posted.diagnostics.test,
    ordinaryActive: posted.diagnostics.ordinary,
    ordinaryEnabled: posted.enabled,
    countUnchanged: true,
    testCooldown: true,
  }
  stage('ctl-system-channel-return')
  async function toggleChannel(checked) {
    await button('提醒渠道设置').click()
    const toggle = await systemNode(
      (n) =>
        n.checkable === 'true' &&
        n.checked === String(checked) &&
        (/switch/i.test(n.class) || /switch/i.test(n['resource-id'])),
      'com.android.settings',
    )
    tap(toggle)
    shell('input', 'keyevent', '4')
  }
  await toggleChannel(true)
  await expect(dialog.locator('dt').filter({ hasText: '饮水提醒渠道' }).locator('+ dd')).toHaveText('已关闭')
  const blocked = await read()
  assert.equal(blocked.diagnostics.channel, 'blocked')
  assert.equal(blocked.runtimeGranted, true)
  await screenshot('control-api36-channel-off')
  await toggleChannel(false)
  await expect(dialog.locator('dt').filter({ hasText: '饮水提醒渠道' }).locator('+ dd')).toHaveText('已开启')
  await button('应用通知设置').click()
  await systemNode((n) => n.package === 'com.android.settings', 'com.android.settings')
  shell('input', 'keyevent', '4')
  stage('ctl-save-redacted-system-document')
  await button('预览脱敏诊断').click()
  const preview = await dialog.getByLabel('诊断 JSON').innerText()
  const json = JSON.parse(preview)
  assert.deepEqual(Object.keys(json).sort(), ['events', 'format', 'version'])
  assert.equal(json.format, 'water-reminder-diagnostics')
  assert.ok(json.events.some((row) => row.event === 'test' && row.submitted))
  for (const row of json.events)
    assert.deepEqual(Object.keys(row).sort(), ['age', 'event', 'generation', 'reason', 'submitted'])
  await button('确认导出诊断文件').click()
  await systemNode((n) => n.class === 'android.widget.EditText')
  await downloads()
  await screenshot('control-api36-save')
  tap(await systemNode((n) => /^save$/i.test(n.text) && n.enabled === 'true'))
  await expect(dialog).toContainText('系统文件已保存')
  const bytes = adb('exec-out', 'cat', '/sdcard/Download/reminder-diagnostics.json')
  assert.equal(bytes.toString(), preview)
  report.control.file = { bytes: bytes.length, sha256: sha(bytes), name: 'reminder-diagnostics.json' }
  await writeFile(path.join(directory, 'reminder-diagnostics.json'), bytes)
  await button('清理日志').click()
  await button('确认清理日志').click()
  await expect(dialog).toContainText('暂无决策记录')
  const cleared = await read()
  assert.equal(cleared.control.revision, posted.control.revision)
  assert.equal(cleared.history.count, posted.history.count)
  assert.ok(cleared.history.pausedUntil > 0)
  await button('提前恢复').click()
  await button('确认控制').click()
  await expect(dialog).toContainText('原生控制已确认')
  assert.equal((await read()).enabled, false)
  assert.equal((await read()).pendingAlarm, false)
  report.control.channelReturn = true
  report.control.clearProtected = true
  report.control.medicalResumeKeptOff = true
}
