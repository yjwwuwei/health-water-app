import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import type { Entity } from '../../src/core/types'
import type { PlanBackup } from '../../src/core/plan-backup'

export const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
export async function outside(page: Page, file: string) {
  const transfer = page.waitForEvent('download')
  await button(page, '导出 JSON 备份').click()
  await (await transfer).saveAs(file)
  const bytes = await readFile(file)
  return {
    data: JSON.parse(bytes.toString()) as PlanBackup,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
}
export function stored(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('health-water-v3')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const get = db.transaction('entities').objectStore('entities').getAll()
      return await new Promise<Entity[]>((resolve, reject) => {
        get.onsuccess = () => resolve(get.result)
        get.onerror = () => reject(get.error)
      })
    } finally {
      db.close()
    }
  })
}
export async function injectReceiptFault(page: Page, kind: 'abort' | 'lost-ack' | 'hold-ack') {
  await page.evaluate((kind) => {
    const put = IDBObjectStore.prototype.put
    const transact = IDBDatabase.prototype.transaction
    let target: IDBTransaction | undefined
    if (kind !== 'abort')
      IDBDatabase.prototype.transaction = function (stores, mode, options) {
        const tx = transact.call(this, stores, mode, options)
        // Register before idb wraps this transaction. IndexedDB dispatches to target listeners in order.
        if (mode === 'readwrite')
          tx.addEventListener(
            'complete',
            (event) => {
              if (tx !== target) return
              event.stopImmediatePropagation()
              document.documentElement.dataset.receipt = 'committed'
              if (kind === 'lost-ack') tx.dispatchEvent(new Event('abort'))
              else
                window.addEventListener(
                  'test-release-receipt',
                  () => tx.dispatchEvent(new Event('complete')),
                  { once: true },
                )
            },
            { once: true },
          )
        return tx
      }
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'meta' && String(value.key).startsWith('receipt:')) {
        IDBObjectStore.prototype.put = put
        const tx = this.transaction
        if (kind === 'abort') {
          const request = put.call(this, value)
          tx.abort()
          return request
        }
        target = tx
        IDBDatabase.prototype.transaction = transact
      }
      return key === undefined ? put.call(this, value) : put.call(this, value, key)
    }
  }, kind)
}
