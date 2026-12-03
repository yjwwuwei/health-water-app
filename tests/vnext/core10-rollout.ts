import { expect, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

const base = '/health-water-app/'
type Fault = '404' | 'interrupted' | 'worker-quota'
export async function rollout(initial: string, candidate: string, fault?: { kind: Fault; entry: string }) {
  let root = initial,
    failures = 0
  const server = createServer(async (req, res) => {
    const name = new URL(req.url!, 'http://localhost').pathname
    if (name === '/') {
      res
        .writeHead(200, { 'Content-Type': 'text/plain' })
        .end('Observation window outside the application scope')
      return
    }
    if (!name.startsWith(base)) {
      res.writeHead(404).end()
      return
    }
    const file = name.slice(base.length) || 'index.html'
    const target = path.resolve(root, file)
    if (!target.startsWith(root + path.sep)) {
      res.writeHead(403).end()
      return
    }
    try {
      let bytes = await readFile(target)
      if (root === candidate && fault && file === fault.entry && fault.kind !== 'worker-quota') {
        failures++
        if (fault.kind === '404') res.writeHead(404).end()
        else {
          res.writeHead(200, { 'Content-Type': 'application/javascript', 'Content-Length': bytes.length })
          res.write(bytes.subarray(0, 32))
          res.socket?.destroy()
        }
        return
      }
      if (root === candidate && file === 'sw.js' && fault?.kind === 'worker-quota') {
        failures++
        bytes = Buffer.concat([
          Buffer.from(
            "Cache.prototype.addAll=async()=>{throw new DOMException('fixture quota','QuotaExceededError')}\n",
          ),
          bytes,
        ])
      }
      const types: Record<string, string> = {
        '.js': 'application/javascript',
        '.html': 'text/html',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
      }
      res
        .writeHead(200, {
          'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        .end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: 'http://127.0.0.1:' + (server.address() as AddressInfo).port + base,
    deploy() {
      root = candidate
    },
    failures: () => failures,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}
export async function ready(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
      )
  })
  await expect(page.locator('.daily-overview')).toHaveAttribute('aria-busy', 'false')
}
export async function update(page: Page) {
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update()
  })
}
