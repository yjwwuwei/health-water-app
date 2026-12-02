import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import test from 'node:test'
import spawn from 'cross-spawn'

const require = createRequire(import.meta.url)
const { runCommand } = require('@capacitor/cli/dist/util/subprocess.js')
const { StdioClientTransport } = require('playwright-core/lib/utilsBundle')
const androidBuild = fileURLToPath(new URL('./android-build.mjs', import.meta.url))
const windows = process.platform === 'win32'
const args = ['two words', 'a "quoted" label', '饮水 Δ', '%WATER_ARGV_LABEL%', '!WATER_ARGV_LABEL!']

test('tool argument compatibility', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'water argv '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = path.join(root, 'android')
  await mkdir(dir)
  await mkdir(path.join(root, 'jdk', 'bin'), { recursive: true })
  const receiver = path.join(dir, 'argv.cjs')
  const receipt = path.join(root, 'calls.txt')
  await writeFile(receipt, '')
  await writeFile(
    receiver,
    [
      "require('node:fs').appendFileSync(process.env.WATER_ARGV_RECEIPT, 'called\\n')",
      'const argv = process.argv.slice(2)',
      "console.log(JSON.stringify(process.env.WATER_ARGV_RPC ? { jsonrpc: '2.0', method: 'argv', params: { argv } } : argv))",
      'process.exitCode = Number(process.env.WATER_ARGV_EXIT || 0)',
    ].join('\n'),
  )
  const fixture = windows
    ? '@echo off\r\nsetlocal DisableDelayedExpansion\r\n"%WATER_ARGV_NODE%" "%~dp0argv.cjs" %*\r\nexit /b %errorlevel%\r\n'
    : '#!/bin/sh\nexec "$WATER_ARGV_NODE" "$WATER_ARGV_RECEIVER" "$@"\n'
  const command = path.join(dir, windows ? 'arguments.cmd' : 'arguments')
  await writeFile(command, fixture, { mode: 0o755 })
  await writeFile(path.join(dir, windows ? 'gradlew.bat' : 'gradlew'), fixture, { mode: 0o755 })
  const env = {
    PATH: process.env.PATH,
    JAVA_HOME: path.join(root, 'jdk'),
    WATER_ARGV_NODE: process.execPath,
    WATER_ARGV_RECEIVER: receiver,
    WATER_ARGV_RECEIPT: receipt,
    WATER_ARGV_LABEL: 'synthetic-value',
  }
  if (windows) {
    for (const key of ['SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP']) env[key] = process.env[key]
  }
  const options = { cwd: root, env, encoding: 'utf8' }

  await t.test('installed cross-spawn and Capacitor/Ionic deliver the original argv', async () => {
    const direct = spawn.sync(command, args, options)
    assert.equal(direct.status, 0, direct.error?.message || direct.stderr)
    assert.deepEqual(JSON.parse(direct.stdout), args)
    assert.deepEqual(JSON.parse(await runCommand(command, args, { cwd: root, env })), args)
  })

  await t.test('Playwright bundled stdio transport preserves the synthetic arguments', async () => {
    const transport = new StdioClientTransport({
      command,
      args,
      cwd: root,
      env: { ...env, WATER_ARGV_RPC: '1' },
    })
    let received
    const closed = new Promise((resolve) => {
      transport.onclose = resolve
    })
    transport.onmessage = (message) => {
      received = message
    }
    try {
      await transport.start()
      await closed
      assert.deepEqual(received?.params?.argv, args)
    } finally {
      await transport.close()
    }
  })

  await t.test('repository Gradle launcher preserves defaults, arguments and the exit code', () => {
    const defaults = spawnSync(process.execPath, [androidBuild], options)
    assert.equal(defaults.status, 0, defaults.stderr)
    assert.deepEqual(JSON.parse(defaults.stdout), ['testDebugUnitTest', 'assembleDebug'])
    const result = spawnSync(process.execPath, [androidBuild, ...args], {
      ...options,
      env: { ...env, WATER_ARGV_EXIT: '23' },
    })
    assert.equal(result.status, 23, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), args)
  })

  await t.test(
    windows
      ? 'batch launchers reject line breaks before starting the child'
      : 'POSIX passes a line break as data',
    async () => {
      if (!windows) {
        const value = ['label\n']
        assert.deepEqual(JSON.parse(await runCommand(command, value, { cwd: root, env })), value)
        return
      }
      const before = await readFile(receipt, 'utf8')
      for (const value of ['label\n', 'label\r', 'label\r\n']) {
        assert.throws(() => spawn.sync(command, [value], options), /line breaks/i)
        await assert.rejects(runCommand(command, [value], { cwd: root, env }), /line breaks/i)
        const transport = new StdioClientTransport({ command, args: [value], cwd: root, env })
        await assert.rejects(transport.start(), /line breaks/i)
        const result = spawnSync(process.execPath, [androidBuild, value], options)
        assert.equal(result.status, 1)
        assert.match(result.stderr, /line breaks/i)
      }
      assert.equal(await readFile(receipt, 'utf8'), before)
    },
  )
})
