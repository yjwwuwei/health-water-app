import { expect } from '@playwright/test'
import { stripVTControlCharacters } from 'node:util'

const unknown = 'unknown'
const deviceTimeout = 18000
const stages = new Set([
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
])
const pidValue = (value) => (/^[1-9]\d{0,8}$/.test(String(value)) ? Number(value) : unknown)

function errorText(value, limit) {
  return stripVTControlCharacters(String(value))
    .replaceAll(process.cwd() + '/', '')
    .slice(0, limit)
}
function errorRecord(stage, error, limit = 320) {
  return {
    stage,
    name: errorText(error?.name ?? 'Error', 80),
    message: errorText(error?.message ?? error, limit),
  }
}

async function bounded(read, ms) {
  let timer
  try {
    return await Promise.race([
      Promise.resolve().then(read),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('diagnostic deadline')), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

function exitForPid(output, pkg, pid) {
  for (const item of output.split(/ApplicationExitInfo #\d+:/).slice(1)) {
    if (Number(item.match(/\bpid=(\d+)\b/)?.[1]) !== pid || item.match(/\bprocess=([^\s]+)/)?.[1] !== pkg)
      continue
    const reason = item.match(/\breason=(\d+)\b/)
    if (reason)
      return {
        pid,
        reason: Number(reason[1]),
        status: item.match(/\bstatus=(-?\d+)/)?.[1] ?? unknown,
        timestamp: item.match(/\btimestamp=(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?)/)?.[1] ?? unknown,
      }
  }
  return unknown
}

export function expectLedgerReady(overview, timeout = deviceTimeout) {
  return expect(overview).toHaveAttribute('aria-busy', 'false', { timeout })
}

export async function launchCore02(
  { device, pkg, shell, inspectAdb, timing },
  assertLedgerReady = expectLedgerReady,
) {
  const start = Date.now()
  const elapsed = () => Date.now() - start
  timing.startedUtc = new Date(start).toISOString()
  timing.appPid = timing.webViewHostPid = unknown
  let phase = 'force-stop',
    page,
    browser,
    stageTimer,
    sampling = true
  const detach = []
  const events = {
    pageClosedMs: unknown,
    pageCrashedMs: unknown,
    webViewClosedMs: unknown,
    contextClosedMs: unknown,
    deviceClosedMs: unknown,
    browserDisconnectedMs: unknown,
  }
  const inspectShell = (...args) => inspectAdb('shell', ...args)
  function observe(emitter, event, name) {
    if (!emitter) return
    const handler = () => {
      events[name] = elapsed()
    }
    emitter.once(event, handler)
    detach.push(() => emitter.off(event, handler))
  }
  const readStage = () =>
    page.locator('[data-boot-stage]').first().getAttribute('data-boot-stage', { timeout: 400 })
  timing.lastBootStage = unknown
  let stageReads = 0
  async function sampleStage() {
    stageReads++
    try {
      const value = await bounded(readStage, 500)
      if (sampling && stages.has(value)) timing.lastBootStage = { stage: value, elapsedMs: elapsed() }
    } catch {
      // Before mount or after loss of the page, retain the last readable code.
    }
    if (sampling && stageReads < 32) stageTimer = setTimeout(sampleStage, 600)
  }
  try {
    observe(device, 'close', 'deviceClosedMs')
    shell('am', 'force-stop', pkg)
    phase = 'start-activity'
    shell('am', 'start', '-W', '-n', pkg + '/com.yjwwuwei.healthwater.MainActivity')
    phase = 'app-pid'
    const pid = shell('pidof', pkg)
    timing.appPid = pidValue(pid)
    phase = 'webview'
    const view = await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 30000 })
    timing.webViewHostPid = pidValue(view.pid())
    observe(view, 'close', 'webViewClosedMs')
    phase = 'attach-page'
    page = await view.page()
    timing.webViewMs = elapsed()
    observe(page, 'close', 'pageClosedMs')
    observe(page, 'crash', 'pageCrashedMs')
    observe(page.context(), 'close', 'contextClosedMs')
    browser = page.context().browser()
    observe(browser, 'disconnected', 'browserDisconnectedMs')
    page.setDefaultTimeout(deviceTimeout)
    phase = 'ledger-ready'
    void sampleStage()
    await assertLedgerReady(page.locator('.daily-overview'))
    timing.ledgerReadyMs = elapsed()
    phase = 'offline-label'
    await expect(page.getByText('离线 · 本地记录')).toBeVisible()
    return page
  } catch (error) {
    // Save the first exception synchronously, before any diagnostic or cleanup can fail.
    timing.firstError = {
      ...errorRecord(phase, error, 1400),
      stack: errorText(error?.stack ?? unknown, 3500),
    }
    timing.elapsedMs = elapsed()
    console.error('CORE-02 first startup error', JSON.stringify(timing.firstError))
    sampling = false
    clearTimeout(stageTimer)
    timing.diagnosticErrors = []
    const lastStage = timing.lastBootStage
    const probe = async (key, read) => {
      try {
        timing[key] = (await bounded(read, 1600)) ?? unknown
      } catch (extra) {
        timing[key] = unknown
        timing.diagnosticErrors.push(errorRecord(key, extra))
      }
    }
    const pid = timing.appPid
    await Promise.all([
      probe('pageClosed', () => page?.isClosed()),
      probe('contextClosed', () => page?.context().isClosed()),
      probe('browserConnected', () => browser?.isConnected()),
      probe('adbState', async () => {
        const value = await inspectAdb('get-state')
        return ['device', 'offline', 'unauthorized'].includes(value) ? value : unknown
      }),
      probe('overviewBusy', () =>
        page
          ?.locator('.daily-overview')
          .first()
          .getAttribute('aria-busy', { timeout: 400 })
          .then((v) => (['true', 'false'].includes(v) ? v : unknown)),
      ),
      probe('recoveryVisible', () => page?.getByRole('region', { name: '恢复本地账本' }).isVisible()),
      probe('lastBootStage', async () => {
        if (page) {
          const value = await readStage()
          if (stages.has(value)) return { stage: value, elapsedMs: elapsed() }
        }
        return lastStage
      }),
      probe('currentAppPid', async () => pidValue(await inspectShell('pidof', pkg))),
      probe('appLogMarkers', async () => {
        if (pid === unknown) return unknown
        const logs = await inspectShell(
          'logcat',
          '-d',
          '-t',
          '80',
          '--pid=' + pid,
          '-s',
          'AndroidRuntime:E',
          'libc:F',
          'chromium:E',
        )
        return {
          fatalExceptions: (logs.match(/FATAL EXCEPTION/g) ?? []).length,
          fatalSignals: (logs.match(/Fatal signal/g) ?? []).length,
          rendererExits: (logs.match(/render process gone|renderer process.*crash/gi) ?? []).length,
        }
      }),
      probe('appExit', async () =>
        pid === unknown
          ? unknown
          : exitForPid(await inspectShell('dumpsys', 'activity', 'exit-info', pkg), pkg, pid),
      ),
    ])
    if (timing.lastBootStage === unknown) timing.lastBootStage = lastStage
    timing.eventsSinceLaunchMs = events
    throw error
  } finally {
    sampling = false
    clearTimeout(stageTimer)
    for (const stop of detach) {
      try {
        stop()
      } catch (error) {
        timing.diagnosticErrors ??= []
        timing.diagnosticErrors.push(errorRecord('remove-observer', error))
      }
    }
  }
}

// Record cleanup errors independently and always attempt to persist the report.
export async function finishCore02(report, cleanup, save) {
  const alreadyFailed = report.status === 'FAIL'
  let firstCleanupError
  for (const [name, action] of [...cleanup, ['write-report', save]]) {
    try {
      await bounded(action, 8000)
    } catch (error) {
      firstCleanupError ??= error
      report.cleanupErrors ??= []
      report.cleanupErrors.push(errorRecord(name, error))
      report.status = 'FAIL'
    }
  }
  if (firstCleanupError) {
    console.error('CORE-02 cleanup errors', JSON.stringify(report.cleanupErrors))
    if (!alreadyFailed) throw firstCleanupError
  }
}
