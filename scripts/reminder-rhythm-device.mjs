import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect } from '@playwright/test'

// Invoked only on the disposable second API 36 CI disk, after its original CORE-02 checks.
export async function deviceRhythm({ page, launch, serial, directory, pkg, shell, adb }) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true')
  assert.equal(serial, 'emulator-5584')
  assert.equal(pkg, 'com.yjwwuwei.healthwater.dev')
  assert.equal(shell('getprop', 'ro.kernel.qemu'), '1')
  const original = {
    auto: shell('settings', 'get', 'global', 'auto_time'),
    autoZone: shell('settings', 'get', 'global', 'auto_time_zone'),
    zone: shell('getprop', 'persist.sys.timezone') || 'Etc/UTC',
    epoch: Number(shell('date', '+%s')) * 1000,
    host: Date.now(),
  }
  const info = {
    synthetic: true,
    checkout: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    stages: [],
    osDelivery: 'NOT_RUN',
    forceStopDelivery: 'NOT_RUN',
  }
  const prefs = () => shell('run-as', pkg, 'cat', 'shared_prefs/water-reminders-v3.xml')
  const number = (key) =>
    Number(prefs().match(new RegExp('<(?:long|int) name="' + key + '" value="(\\d+)"'))?.[1] ?? 0)
  const setTime = (at) => shell('su', '0', 'cmd', 'alarm', 'set-time', String(at))
  const setZone = (zone) => shell('su', '0', 'cmd', 'alarm', 'set-timezone', zone)
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const read = (p) => p.evaluate(() => window.Capacitor.nativePromise('WaterReminders', 'status', {}))
  try {
    shell('settings', 'put', 'global', 'auto_time', '0')
    shell('settings', 'put', 'global', 'auto_time_zone', '0')
    setZone('Etc/UTC')
    const tomorrow = new Date(original.epoch)
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    tomorrow.setUTCHours(9, 0, 0, 0)
    const slot = tomorrow.getTime()
    setTime(slot - 3600000)
    page = await launch()
    await page.getByRole('navigation').getByRole('button', { name: '设置' }).click()
    await button(page, '编辑作息与预览').click()
    await button(page, '每天一致').click()
    await button(page, '添加静音区间').click()
    await button(page, '预览未来 7 天').click()
    await writeFile(path.join(directory, 'rhythm-android-preview.png'), adb('exec-out', 'screencap', '-p'))
    await button(page, '保存本机作息').click()
    await expect
      .poll(async () => {
        const s = await read(page)
        return s.config?.rhythm?.quiet?.length === 1 && s.pendingAlarm && s.nextAt === slot
      })
      .toBe(true)
    const before = await read(page)
    info.before = { generation: before.generation, nextAt: before.nextAt, quiet: before.config.rhythm.quiet }
    assert.ok(shell('dumpsys', 'alarm').includes(pkg))
    info.stages.push('saved advanced rhythm and read system alarm')
    await button(page, '查看提醒状态与暂停').click()
    const controls = page.getByRole('dialog', { name: '提醒控制中心' })
    await controls.getByLabel('当地日期和时刻').fill(new Date(slot - 60000).toISOString().slice(0, 16))
    await button(controls, '暂停到指定时刻').click()
    await button(controls, '确认控制').click()
    await expect(controls.locator('.reminder-control > [role=status]')).toHaveText('原生控制已确认')
    const paused = await read(page)
    assert.equal(paused.history.pausedUntil, slot - 60000)
    assert.equal(paused.enabled, true)
    await writeFile(path.join(directory, 'control-paused.png'), adb('exec-out', 'screencap', '-p'))
    info.pause = {
      end: paused.history.pausedUntil,
      sourceZone: paused.control.zone,
      deviceZone: shell('getprop', 'persist.sys.timezone'),
      revision: paused.control.revision,
      count: paused.history.count,
    }
    shell('input', 'keyevent', 'KEYCODE_HOME')
    await expect
      .poll(
        () => {
          shell('am', 'kill', pkg)
          try {
            return !shell('pidof', pkg)
          } catch {
            return true
          }
        },
        { timeout: 20000 },
      )
      .toBe(true)
    info.stages.push('background process reclaimed without force-stop')
    setZone('Asia/Kathmandu')
    await expect.poll(() => number('generation'), { timeout: 15000 }).toBeGreaterThan(before.generation)
    const shifted = number('nextAt')
    assert.equal(number('pausedUntil'), info.pause.end)
    assert.ok(shifted >= info.pause.end && shifted !== slot)
    info.zoneReplan = { generation: number('generation'), nextAt: shifted }
    setZone('Etc/UTC')
    setTime(slot - 15000)
    await expect.poll(() => number('nextAt'), { timeout: 12000 }).toBe(slot)
    await expect.poll(() => number('pausedUntil')).toBe(0)
    assert.equal(number('count'), info.pause.count)
    info.stages.push('absolute pause survived process reclamation and travel; expired before the future slot')
    // Production inexact alarm. No FIRE broadcast or shortened production interval is used here.
    const deadline = Date.now() + 85000
    while (Date.now() < deadline && number('lastSentAt') < slot) await new Promise((r) => setTimeout(r, 1000))
    const sent = number('lastSentAt')
    if (sent >= slot) {
      await expect
        .poll(() =>
          shell('dumpsys', 'notification')
            .split('\n')
            .some(
              (line) => line.includes('NotificationRecord(') && line.includes(pkg) && line.includes('id=30'),
            ),
        )
        .toBe(true)
      info.osDelivery = 'PASS'
      info.deliveredAt = sent
      const previousGeneration = number('generation')
      setTime(slot - 60000)
      await expect
        .poll(() => number('generation') > previousGeneration && number('nextAt') > sent, { timeout: 15000 })
        .toBe(true)
      assert.equal(number('lastSentAt'), sent)
      info.rollback = { generation: number('generation'), nextAt: number('nextAt'), lastSentAt: sent }
      info.stages.push('wall clock rolled behind a real delivery and native rescheduled beyond it')
    } else info.osDelivery = 'NOT_OBSERVED_WITHIN_85_SECONDS'
    info.expectedAt = slot
    const generation = number('generation')
    adb('reboot')
    await expect
      .poll(
        () => {
          try {
            return (
              shell('getprop', 'sys.boot_completed') === '1' &&
              number('generation') > generation &&
              number('nextAt') > 0
            )
          } catch {
            return false
          }
        },
        { timeout: 180000, intervals: [1000, 2000] },
      )
      .toBe(true)
    info.boot = { generation: number('generation'), nextAt: number('nextAt') }
    info.stages.push('real emulator reboot restored a future alarm')
    info.status = 'PASS'
  } catch (error) {
    info.status = 'FAIL'
    info.error = String(error).split('\n')[0]
    info.controlMessage = await page
      .locator('.reminder-control > [role=status]')
      .allTextContents()
      .catch(() => [])
    const failed = await read(page).catch(() => null)
    if (failed)
      info.controlAtFailure = {
        generation: failed.generation,
        revision: failed.control?.revision,
        kind: failed.control?.kind,
        pausedUntil: failed.history?.pausedUntil,
        reason: failed.reason,
      }
    try {
      await writeFile(path.join(directory, 'rhythm-control-failure.png'), adb('exec-out', 'screencap', '-p'))
    } catch {
      /* The guest may have gone offline during the reboot check. */
    }
    throw error
  } finally {
    await writeFile(path.join(directory, 'reminder-rhythm-device.json'), JSON.stringify(info, null, 2) + '\n')
    console.log('REM-03 device evidence', JSON.stringify(info))
    setTime(original.epoch + Date.now() - original.host)
    setZone(original.zone)
    shell('settings', 'put', 'global', 'auto_time_zone', original.autoZone)
    shell('settings', 'put', 'global', 'auto_time', original.auto)
  }
}
