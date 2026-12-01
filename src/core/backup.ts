import { checkBackupSize } from './validation'
export { backupBytes } from './validation'
import type { ProfileBinding } from './drink-contract'
import type { Entity } from './types'

export interface ImportPreview {
  added: number
  identical: number
  enriched?: number
  conflicts: number
  total: number
  cupCount?: number
  cupConflicts?: number
}
export const backupRows = 20000
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  )
}
export const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b)
export type ImportPolicy = 'keep' | 'replace'
export interface ImportCommand {
  id: string
  binding: ProfileBinding
  policy: ImportPolicy
  digest: string
  ledgerId: string | null
}
export interface CheckedImport extends ImportPreview {
  command: ImportCommand
  guard: string
  version: 3 | 4 | 5
  planCount?: number
  hold?: boolean
  range: string
  enriched: number
  deleted: number
  blocked: number
  cupAdded: number
  cupDefaults: number
  cupConflicts: number
  links: number
  changed: number
  differenceCount: number
  differences: string[]
}
export interface ImportPoint {
  plans?: number
  id: string
  createdAt: number
  rows: number
  cups: number
  links: number
  restored: boolean
}
export interface RestoreImpact {
  hold?: boolean
  point: ImportPoint
  binding: ProfileBinding
  tombstone: number
  previous: number
  copies: { originalId: string; entityId: string }[]
}
export interface CsvFile {
  contents: string
  count: number
  first: string
  last: string
}
export function dateSpan(rows: Entity[]) {
  let first = '',
    last = ''
  for (const { date } of rows) {
    if (!first || date < first) first = date
    if (date > last) last = date
  }
  return { first, last }
}

export async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}
// Applies before domain validation, including to unknown fields that will be rejected.
export function boundedJson(raw: string): Record<string, unknown> {
  checkBackupSize(raw)
  let root: unknown
  try {
    root = JSON.parse(raw)
  } catch {
    throw new Error('JSON 已截断或格式损坏')
  }
  function visit(value: unknown, depth: number) {
    if (depth > 8) throw new Error('备份嵌套超过 8 层')
    if (typeof value === 'string' && value.length > 512) throw new Error('备份字符串超过 512 字符')
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) {
      if (value.length > backupRows) throw new Error('备份集合超过 20000 条')
      for (const item of value) visit(item, depth + 1)
    } else {
      const keys = Object.keys(value)
      if (keys.length > 32 || keys.some((k) => k.length > 64)) throw new Error('备份字段过多或过长')
      for (const item of Object.values(value)) visit(item, depth + 1)
    }
  }
  visit(root, 0)
  if (!root || typeof root !== 'object' || Array.isArray(root)) throw new Error('不支持此备份格式')
  return root as Record<string, unknown>
}
export function fields(value: unknown, allowed: string) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.split(' ').includes(k))
  )
    throw new Error('备份含未知或不支持的字段')
}
export function checkEntityFields(e: Entity) {
  const extra =
    e?.kind === 'entry' ? ' occurredAt timeZone source' : e?.kind === 'legacy' ? ' origin originalDate' : ''
  fields(e, 'id profile kind version updatedAt deleted date amountMl' + extra)
  if (!Number.isSafeInteger(e.version) || e.version < 1 || e.version >= Number.MAX_SAFE_INTEGER - 1)
    throw new Error('记录版本无效或无法安全递增')
  if (
    typeof e.id !== 'string' ||
    !e.id.trim() ||
    e.id === '.' ||
    e.id === '..' ||
    [...e.id].some((c) => c === '/' || c === '\\' || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw new Error('记录标识无效')
}
