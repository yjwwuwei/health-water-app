import { backupRows, dateSpan, sha256, type CsvFile } from '../core/backup'
import { positiveMl, validDate } from '../core/dates'
import { beverageNames } from '../core/drink-contract'
import { readDetails } from './local-details'
import type { Reading } from './backup-plan'

export const csvHeader = [
  '记录 ID',
  '记录类型',
  '归属日期',
  '发生时间 UTC',
  '保存时区',
  '容量 mL',
  '饮品历史名称',
  '杯型历史名称',
  '来源',
  '旧汇总原始 UTC 日期',
] as const
function textCell(text: string) {
  // Neutralize formula introducers even after Unicode whitespace, and leading control characters.
  const first = text.codePointAt(0)
  const unsafe = (first !== undefined && first < 32) || /^[\s\uFEFF]*[=+@-]/u.test(text)
  return '"' + ((unsafe ? "'" : '') + text).replaceAll('"', '""') + '"'
}
export async function buildCsv(tx: Reading, range?: { start: string; end: string }): Promise<CsvFile> {
  if (range && (!validDate(range.start) || !validDate(range.end) || range.start > range.end))
    throw new Error('请选择有效的起止日期')
  const bounds = IDBKeyRange.bound(['guest', range?.start ?? ''], ['guest', range?.end ?? '\uffff'])
  const index = tx.objectStore('entities').index('profile-date')
  let cursor = await index.openCursor(bounds)
  const rows = []
  while (cursor) {
    if (!cursor.value.deleted && cursor.value.kind !== 'goal') {
      rows.push(cursor.value)
      if (rows.length > backupRows) throw new Error('CSV 超过 20000 条，请缩小日期范围')
    }
    cursor = await cursor.continue()
  }
  const details = new Map((await readDetails(tx, rows)).map((d) => [d.entityId, d]))
  const lines = [csvHeader.map(textCell).join(',')]
  for (const e of rows) {
    const entry = e.kind === 'entry' ? e : null,
      d = details.get(e.id)
    const privateId = e.id.startsWith('legacy-cloud-') || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(e.id)
    const legacySource = e.kind === 'legacy' ? e.origin.split(':', 1)[0] : ''
    const cells = [
      privateId ? 'sha256-' + (await sha256(e.id)) : e.id,
      entry ? '逐笔' : '旧 UTC 日汇总',
      e.date,
      entry ? new Date(entry.occurredAt).toISOString() : '',
      entry?.timeZone ?? '',
      positiveMl(e.amountMl),
      d?.beverageSnapshot?.label ?? (d ? beverageNames[d.beverage] : ''),
      d?.cup?.label ?? '',
      entry?.source ??
        (['v1-local-utc', 'v2-local-utc', 'v2-cloud-utc'].includes(legacySource) ? legacySource : ''),
      e.kind === 'legacy' ? e.originalDate : '',
    ]
    lines.push(cells.map((v) => (typeof v === 'number' ? String(v) : textCell(v))).join(','))
  }
  return { contents: '\uFEFF' + lines.join('\r\n') + '\r\n', count: rows.length, ...dateSpan(rows) }
}
