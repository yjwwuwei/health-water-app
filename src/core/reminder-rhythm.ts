import { localDate, shiftDate } from './dates'
import { wallTime, wallTimeChoices } from './wall-time'
import type { ReminderConfig } from './types'

export interface RhythmWindow {
  days: number[]
  start: string
  end: string
}
export interface Rhythm {
  version: number
  awake: RhythmWindow[]
  quiet: RhythmWindow[]
}
export const weekdays = [1, 2, 3, 4, 5, 6, 7]
export const dailyRhythm = (start: string, end: string): Rhythm => ({
  version: 1,
  awake: [{ days: [...weekdays], start, end }],
  quiet: [],
})
export const scheduleOf = (config: ReminderConfig) => config.rhythm ?? dailyRhythm(config.start, config.end)
export const reasons = {
  DISABLED: '普通提醒已关闭',
  MEDICAL: '医嘱计划暂停普通提醒',
  PERMISSION: '尚未获得通知权限',
  CHANNEL: '系统通知或提醒渠道已关闭',
  VERSION: '作息版本或配置无法识别',
  STALE: '资料摘要等待重新核对',
  OLD_EVENT: '旧作息或资料的事件已失效',
  DUPLICATE: '此事件已处理',
  CLOCK: '设备时间回拨',
  QUIET: '处于静音区间',
  ASLEEP: '在清醒区间外',
  GOAL: '今日计入量已达到目标',
  UNKNOWN: '记录口径不完整',
  COOLDOWN: '记录后冷却中',
  CAP: '今日提醒已达发送上限',
  PAUSED: '提醒已暂停',
  EXPIRED: '提醒已过期',
  WAIT: '等待下个候选时刻',
  DUE: '候选时刻已到',
  NO_SLOT: '七天内没有可用候选',
} as const
export type Reason = keyof typeof reasons
export type DayGate = 'open' | 'reached' | 'unknown' | 'medical'
export interface RhythmFacts {
  scope: string
  days: Record<string, DayGate>
  hold: boolean
  lastRecordAt: number
  revision: number
}
export interface RhythmHistory {
  lastSentAt: number
  countDay: string
  count: number
  pausedUntil: number
  snoozeAt: number
  lastId: string
}
export const emptyHistory: RhythmHistory = {
  lastSentAt: 0,
  countDay: '',
  count: 0,
  pausedUntil: 0,
  snoozeAt: 0,
  lastId: '',
}
export const defaultGuard = { cooldownMinutes: 30, dailyLimit: 4 }
export function validGuard(g: typeof defaultGuard) {
  return !!g && [30, 60, 120].includes(g.cooldownMinutes) && [1, 2, 3, 4].includes(g.dailyLimit)
}
export interface RhythmInput {
  guard?: typeof defaultGuard
  now: number
  zone: string
  generation: number
  enabled: boolean
  permission: boolean
  channel: boolean
  rhythm: Rhythm
  interval: number
  facts: RhythmFacts
  history: RhythmHistory
  event?: { at: number; id: string }
}
export interface Decision {
  action: 'send' | 'defer' | 'suppress'
  reason: Reason
  nextAt: number | null
  eventId: string | null
  generation: number
}
const week = 7 * 1440
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const minute = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3))
const weekday = (date: string) => (new Date(date + 'T12:00Z').getUTCDay() + 6) % 7
export function validateRhythm(r: Rhythm, interval: number) {
  if (r?.version !== 1 || ![30, 60, 90, 120].includes(interval)) throw new Error(reasons.VERSION)
  for (const rows of [r.awake, r.quiet]) {
    if (!Array.isArray(rows) || rows.length > 8) throw new Error('每类区间最多八个')
    for (const row of rows) {
      if (
        !row ||
        !Array.isArray(row.days) ||
        !row.days.length ||
        row.days.length > 7 ||
        new Set(row.days).size !== row.days.length ||
        !row.days.every((d) => weekdays.includes(d))
      )
        throw new Error('每个区间至少选择一天，星期不能重复')
      if (!clock.test(row.start) || !clock.test(row.end) || row.start === row.end)
        throw new Error('请填写不同的有效起止时刻')
    }
  }
}
function coverage(rows: RhythmWindow[]) {
  const covered = new Uint8Array(week)
  for (const row of rows) {
    const start = minute(row.start),
      duration = (minute(row.end) - start + 1440) % 1440
    for (const day of row.days) {
      const first = (day - 1) * 1440 + start
      for (let n = first; n < first + duration; n++) covered[n % week] = 1
    }
  }
  return covered
}
export function rhythmCalendar(input: RhythmInput) {
  if (input.guard !== undefined && !validGuard(input.guard)) throw new Error(reasons.VERSION)
  validateRhythm(input.rhythm, input.interval)
  const awake = coverage(input.rhythm.awake),
    quiet = coverage(input.rhythm.quiet)
  const start = awake.findIndex((v, i) => !!v && !awake[(i + week - 1) % week])
  const slots: number[][] = Array.from({ length: 7 }, () => [])
  let consecutive = 0
  for (let n = 0; n < week; n++) {
    const i = (n + Math.max(0, start)) % week
    if (!awake[i]) consecutive = 0
    else if (consecutive++ % input.interval === 0 && !quiet[i]) slots[Math.floor(i / 1440)].push(i % 1440)
  }
  return { awake, quiet, slots }
}
type Calendar = ReturnType<typeof rhythmCalendar>
export function quietNow(rhythm: Rhythm, at: number, zone: string) {
  const local = wallTime(at, zone)
  return !!coverage(rhythm.quiet)[weekday(local.slice(0, 10)) * 1440 + minute(local.slice(11))]
}
export function slotReason(i: RhythmInput, at: number, c: Calendar): Reason | null {
  const w = wallTime(at, i.zone),
    day = w.slice(0, 10),
    index = weekday(day) * 1440 + minute(w.slice(11))
  if (at < i.history.pausedUntil) return 'PAUSED'
  if (c.quiet[index]) return 'QUIET'
  if (!c.awake[index]) return 'ASLEEP'
  const fact = i.facts.days[day]
  if (!fact) return 'STALE'
  if (fact === 'medical') return 'MEDICAL'
  if (fact === 'reached') return 'GOAL'
  if (fact !== 'open') return 'UNKNOWN'
  if (i.facts.lastRecordAt && at < i.facts.lastRecordAt + (i.guard ?? defaultGuard).cooldownMinutes * 60000)
    return 'COOLDOWN'
  if (i.history.countDay === day && i.history.count >= (i.guard ?? defaultGuard).dailyLimit) return 'CAP'
  return null
}
export const eventIdentity = (i: RhythmInput, at: number) =>
  [i.facts.scope, i.generation, i.zone, at].join('|')
export function candidates(i: RhythmInput, c: Calendar, day: string) {
  const list: number[] = []
  for (const m of c.slots[weekday(day)]) {
    const time = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
    const at = wallTimeChoices(day + 'T' + time, i.zone)[0]?.at
    if (at !== undefined) list.push(at)
  }
  if (
    i.history.snoozeAt > 0 &&
    localDate(i.history.snoozeAt, i.zone) === day &&
    !slotReason(i, i.history.snoozeAt, c)
  )
    list.push(i.history.snoozeAt)
  return [...new Set(list)].sort((a, b) => a - b)
}
export function decideRhythm(i: RhythmInput): Decision {
  const result = (action: Decision['action'], reason: Reason, at: number | null = null): Decision => ({
    action,
    reason,
    nextAt: at,
    eventId: at === null ? null : eventIdentity(i, at),
    generation: i.generation,
  })
  if (i.facts.hold) return result('suppress', 'MEDICAL')
  if (!i.enabled) return result('suppress', 'DISABLED')
  if (!i.permission) return result('suppress', 'PERMISSION')
  if (!i.channel) return result('suppress', 'CHANNEL')
  if (!i.facts.scope) return result('suppress', 'STALE')
  let c: Calendar
  try {
    c = rhythmCalendar(i)
  } catch {
    return result('suppress', 'VERSION')
  }
  const rolledBack = i.history.lastSentAt > i.now
  const today = localDate(i.now, i.zone),
    current = rolledBack ? 'CLOCK' : slotReason(i, i.now, c)
  const e = i.event
  if (e) {
    if (rolledBack) return result('suppress', 'CLOCK')
    if (e.id !== eventIdentity(i, e.at)) return result('suppress', 'OLD_EVENT')
    if (i.history.lastId === e.id || e.at <= i.history.lastSentAt) return result('suppress', 'DUPLICATE')
    if (i.now - e.at > 10 * 60000) return result('suppress', 'EXPIRED')
    if (e.at <= i.now) {
      if (current) return result('suppress', current)
      if (e.at < i.history.snoozeAt) return result('suppress', 'PAUSED')
      if (!candidates(i, c, today).includes(e.at) || slotReason(i, e.at, c))
        return result('suppress', 'OLD_EVENT')
      return result('send', 'DUE', e.at)
    }
  }
  for (let d = 0; d < 7; d++) {
    for (const at of candidates(i, c, shiftDate(today, d))) {
      if (at > Math.max(i.now, i.history.lastSentAt) && at >= i.history.snoozeAt && !slotReason(i, at, c))
        return result('defer', current ?? 'WAIT', at)
    }
  }
  return result(
    'suppress',
    !Object.keys(i.facts.days).includes(today)
      ? 'STALE'
      : current && !['ASLEEP', 'QUIET'].includes(current)
        ? current
        : 'NO_SLOT',
  )
}
