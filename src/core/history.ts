import { localDate, positiveMl, shiftDate } from './dates'
import { beverageNames, type Beverage, type EntryDetails, type ProfileBinding } from './drink-contract'
import { resolveWallTime, wallTime } from './wall-time'
import type { DrinkEntry, LegacyDaily } from './types'

export type HistoryRow = (DrinkEntry | LegacyDaily) & { details?: EntryDetails }
export type HistoryCursor = { date: string; id: string }
export type TargetVersion = { id: string; version: number }
export const selectionLimit = 100
export const sourceNames = { manual: '手动记录', pose: '趣味打卡', unknown: '来源未知' } as const
export function historySource(e: HistoryRow): keyof typeof sourceNames {
  return e.kind === 'entry' && (e.source === 'manual' || e.source === 'pose') ? e.source : 'unknown'
}
export function beverageLabel(row: HistoryRow) {
  return row.details?.beverageSnapshot?.label ?? beverageNames[row.details?.beverage ?? 'legacy-unspecified']
}
export interface HistoryFilters {
  beverage: Beverage | ''
  source: keyof typeof sourceNames | ''
  text: string
}
export function filterHistory(rows: HistoryRow[], filters: HistoryFilters) {
  const text = filters.text.trim().toLocaleLowerCase()
  return rows.filter((row) => {
    const beverage = row.details?.beverage ?? 'legacy-unspecified'
    if (filters.beverage && filters.beverage !== beverage) return false
    if (filters.source && filters.source !== historySource(row)) return false
    return (
      !text ||
      [row.details?.cup?.label, beverageLabel(row), beverageNames[beverage]].some((label) =>
        label?.toLocaleLowerCase().includes(text),
      )
    )
  })
}
export type Occurrence = Pick<DrinkEntry, 'occurredAt' | 'date' | 'timeZone' | 'amountMl'>
export type HistoryAction =
  | { kind: 'edit'; target: TargetVersion; occurredAt: number; timeZone: string; amountMl: number }
  | { kind: 'shift'; targets: TargetVersion[]; days: number }
  | { kind: 'restore'; snapshotId: string }
export interface HistoryCommand {
  id: string
  binding: ProfileBinding
  action: HistoryAction
}
export interface HistoryChange {
  before: DrinkEntry
  after: Occurrence
  details?: EntryDetails
}
export interface DayImpact {
  evaluations: { before: import('./plans').GoalEvaluation; after: import('./plans').GoalEvaluation }
  date: string
  before: number
  after: number
  goal: number | null
}
export interface HistoryPreview {
  command: HistoryCommand
  changes: HistoryChange[]
  days: DayImpact[]
  problems: string[]
}
export interface SnapshotInfo {
  id: string
  createdAt: number
  count: number
  shift: number
  restored: boolean
}
export function occurrence(entry: Occurrence): Occurrence {
  return {
    occurredAt: entry.occurredAt,
    date: entry.date,
    timeZone: entry.timeZone,
    amountMl: entry.amountMl,
  }
}
export function moveOccurrence(
  entry: DrinkEntry,
  action: Exclude<HistoryAction, { kind: 'restore' }>,
): Occurrence {
  const timeZone = action.kind === 'edit' ? action.timeZone : entry.timeZone
  let occurredAt: number
  if (action.kind === 'shift') {
    const day = shiftDate(entry.date, action.days)
    // Wall-time resolution chooses the target offset. Preserve seconds and milliseconds too.
    occurredAt =
      resolveWallTime(day + wallTime(entry.occurredAt, timeZone).slice(10), timeZone) +
      (entry.occurredAt % 60000)
  } else {
    occurredAt = action.occurredAt
  }
  if (!Number.isSafeInteger(occurredAt) || occurredAt < 0 || occurredAt > Date.now())
    throw new Error('目标时间无效或在未来')
  return {
    occurredAt,
    timeZone,
    date: localDate(occurredAt, timeZone),
    amountMl: positiveMl(action.kind === 'edit' ? action.amountMl : entry.amountMl),
  }
}
