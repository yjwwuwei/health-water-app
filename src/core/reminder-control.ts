import { localDate } from './dates'
import { resolveWallTime } from './wall-time'

export type ControlKind = 'hour' | 'today' | 'until' | 'resume' | 'snooze' | 'cancelSnooze'
export interface GuardReceiptInput {
  id: string
  scope: string
  generation: number
  revision: number
}
export interface ControlCommand {
  kind: ControlKind
  id: string
  scope: string
  generation: number
  revision: number
  until?: number
  zone?: string
  event?: string
}

// First instant outside this local date, including offset transitions at midnight or skipped dates.
export function nextMidnight(now: number, zone: string) {
  const date = localDate(now, zone)
  let low = now,
    high = now + 48 * 3600000
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (localDate(mid, zone) === date) low = mid
    else high = mid
  }
  return high
}

export function pauseEnd(
  kind: 'hour' | 'today' | 'until',
  now: number,
  zone: string,
  wall = '',
  offset = '',
) {
  const end =
    kind === 'hour'
      ? now + 3600000
      : kind === 'today'
        ? nextMidnight(now, zone)
        : resolveWallTime(wall, zone, offset)
  if (end <= now || end > now + 366 * 86400000) throw new Error('请选择未来一年内的时刻')
  return end
}
