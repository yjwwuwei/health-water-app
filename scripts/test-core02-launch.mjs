import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { stripVTControlCharacters } from 'node:util'
import { chromium, expect } from '@playwright/test'
import { expectLedgerReady, finishCore02, launchCore02 } from './core02-launch.mjs'

const pkg = 'com.yjwwuwei.healthwater.dev'
let browser
before(async () => {
  browser = await chromium.launch()
})
after(async () => {
  await browser?.close()
})

async function fixture(t, html) {
  const page = await browser.newPage()
  t.after(() => page.context().close())
  await page.setContent(html)
  // ADB and AndroidWebView are synthetic. Page lifecycle, DOM and readiness assertions use Chromium.
  const view = Object.assign(new EventEmitter(), { pid: () => 321, page: async () => page })
  const device = Object.assign(new EventEmitter(), { webView: async () => view })
  const timing = {}
  const inspectAdb = async (...args) => {
    assert.equal(
      timing.firstError.stage,
      'ledger-ready',
      'primary error must be recorded before device diagnostics',
    )
    const command = args.join(' ')
    switch (command) {
      case 'get-state':
        return 'device'
      case 'shell pidof ' + pkg:
        return '321'
      case 'shell logcat -d -t 80 --pid=321 -s AndroidRuntime:E libc:F chromium:E':
        return 'AndroidRuntime: FATAL EXCEPTION (private sample)'
      case 'shell dumpsys activity exit-info ' + pkg:
        return (
          'ApplicationExitInfo #0:\n pid=123 process=' +
          pkg +
          ' reason=8 (OTHER)\nApplicationExitInfo #1:\n pid=321 process=' +
          pkg +
          ' reason=4 (CRASH) status=9 timestamp=2026-12-03 01:02:03.004 description=private sample'
        )
      default:
        throw new Error('unexpected diagnostic command')
    }
  }
  return { page, device, pkg, timing, inspectAdb, shell: (...args) => (args[0] === 'pidof' ? '321' : '') }
}

async function checkFailure(scene, assertion, receipt) {
  let primary
  await assert.rejects(
    launchCore02(scene, async (overview) => {
      try {
        await assertion(overview)
      } catch (error) {
        primary = error
        throw error
      }
    }),
    (error) => {
      assert.ok(primary instanceof Error)
      assert.strictEqual(error, primary)
      return true
    },
  )
  const row = scene.timing
  assert.equal(row.firstError.stage, 'ledger-ready')
  assert.equal(row.firstError.name, primary.name)
  assert.equal(
    row.firstError.message,
    stripVTControlCharacters(primary.message)
      .replaceAll(process.cwd() + '/', '')
      .slice(0, 1400),
  )
  assert.match(row.firstError.message, /toHaveAttribute/)
  assert.match(row.firstError.stack, /test-core02-launch.mjs/)
  assert.equal(row.ledgerReadyMs, undefined)
  assert.ok(!JSON.stringify(row).includes('private sample'))
  if (process.env.CORE02_DIAGNOSTIC_EVIDENCE) {
    const dir = process.env.CORE02_DIAGNOSTIC_EVIDENCE
    await mkdir(dir, { recursive: true })
    await writeFile(
      path.join(dir, receipt + '.json'),
      JSON.stringify(
        {
          synthetic: true,
          device: 'ADB fixture',
          page: 'Chromium',
          outcome: 'FAIL',
          sameException: true,
          ...row,
        },
        null,
        2,
      ) + '\n',
    )
  }
  return row
}
const expectReady = (overview) => expectLedgerReady(overview, 200)

test('first readiness error survives failed DOM, denied ADB and a stalled probe', async (t) => {
  const scene = await fixture(t, '<main data-boot-stage="binding"></main>')
  const inspect = scene.inspectAdb
  scene.inspectAdb = (...args) => {
    if (args[0] === 'get-state') return new Promise(() => {})
    if (args[1] === 'logcat') throw new Error('adb diagnostic unavailable (denied)')
    return inspect(...args)
  }
  const row = await checkFailure(scene, expectReady, 'secondary-errors')
  assert.equal(row.overviewBusy, 'unknown')
  assert.equal(row.appLogMarkers, 'unknown')
  assert.equal(row.adbState, 'unknown')
  assert.deepEqual(row.diagnosticErrors.map((e) => e.stage).sort(), [
    'adbState',
    'appLogMarkers',
    'overviewBusy',
  ])
  assert.equal(row.diagnosticErrors.find((e) => e.stage === 'adbState').message, 'diagnostic deadline')
  assert.equal(row.recoveryVisible, false)
  assert.equal(row.currentAppPid, 321)
  assert.equal(row.lastBootStage.stage, 'binding')
})

test('closed page retains its last readable stage and the original readiness error', async (t) => {
  const scene = await fixture(t, '<main data-boot-stage="firstRead"></main>')
  const { page } = scene
  const row = await checkFailure(
    scene,
    async (overview) => {
      await expect.poll(() => scene.timing.lastBootStage?.stage).toBe('firstRead')
      await page.close()
      await expectReady(overview)
    },
    'closed-page',
  )
  assert.equal(row.pageClosed, true)
  assert.equal(typeof row.eventsSinceLaunchMs.pageClosedMs, 'number')
  assert.equal(row.eventsSinceLaunchMs.pageCrashedMs, 'unknown')
  assert.equal(row.lastBootStage.stage, 'firstRead')
  assert.equal(row.recoveryVisible, 'unknown')
  assert.ok(row.diagnosticErrors.some((e) => e.stage === 'recoveryVisible'))
})

test('readable diagnostics preserve a failing readiness assertion and only export scoped facts', async (t) => {
  const scene = await fixture(
    t,
    '<main data-boot-stage="open"><div class="daily-overview" aria-busy="true"></div><section aria-label="恢复本地账本">test</section></main>',
  )
  const row = await checkFailure(scene, expectReady, 'readable-page')
  assert.deepEqual(row.diagnosticErrors, [])
  assert.equal(row.pageClosed, false)
  assert.equal(row.browserConnected, true)
  assert.equal(row.webViewHostPid, 321)
  assert.equal(row.overviewBusy, 'true')
  assert.equal(row.recoveryVisible, true)
  assert.equal(row.lastBootStage.stage, 'open')
  assert.deepEqual(row.appLogMarkers, { fatalExceptions: 1, fatalSignals: 0, rendererExits: 0 })
  assert.deepEqual(row.appExit, { pid: 321, reason: 4, status: '9', timestamp: '2026-12-03 01:02:03.004' })
})

test('cleanup still archives FAIL and preserves the previously thrown error', async () => {
  const primary = new Error('original readiness failure'),
    close = new Error('close failed')
  const report = { status: 'FAIL' }
  let saved
  await assert.rejects(
    async () => {
      try {
        throw primary
      } finally {
        await finishCore02(
          report,
          [
            [
              'close-device',
              () => {
                throw close
              },
            ],
          ],
          () => {
            saved = structuredClone(report)
          },
        )
      }
    },
    (e) => e === primary,
  )
  assert.equal(saved.status, 'FAIL')
  assert.equal(saved.cleanupErrors[0].stage, 'close-device')
  assert.equal(saved.cleanupErrors[0].message, close.message)
  const previouslyPassing = { status: 'PASS' }
  await assert.rejects(
    finishCore02(
      previouslyPassing,
      [
        [
          'close-device',
          () => {
            throw close
          },
        ],
      ],
      () => {},
    ),
    (e) => e === close,
  )
  assert.equal(previouslyPassing.status, 'FAIL')
})
