import { expect, it } from 'vitest'
import { nextMidnight, pauseEnd } from '../../src/core/reminder-control'
import { wallTime } from '../../src/core/wall-time'

it.each([
  ['2026-03-08T05:00Z', 'America/New_York', '2026-03-09T04:00Z'],
  ['2026-11-01T04:00Z', 'America/New_York', '2026-11-02T05:00Z'],
  ['2011-12-29T12:00Z', 'Pacific/Apia', '2011-12-30T10:00Z'],
  ['2026-12-31T18:14Z', 'Asia/Kathmandu', '2026-12-31T18:15Z'],
])('today ends at the first instant outside %s in %s', (now, zone, end) => {
  expect(nextMidnight(Date.parse(now), zone)).toBe(Date.parse(end))
})
it('separates fixed durations, gaps, both fold offsets and the destination wall clock', () => {
  const zone = 'America/New_York',
    now = Date.parse('2026-03-08T05:30Z')
  expect(pauseEnd('hour', now, zone)).toBe(now + 3600000)
  expect(() => pauseEnd('until', now, zone, '2026-03-08T02:30')).toThrow('没有这个')
  expect(() => pauseEnd('until', now, zone, '2026-11-01T01:30')).toThrow('两次')
  const first = pauseEnd('until', now, zone, '2026-11-01T01:30', '-240')
  const second = pauseEnd('until', now, zone, '2026-11-01T01:30', '-300')
  expect(second - first).toBe(3600000)
  expect(wallTime(first, 'Asia/Kathmandu')).toBe('2026-11-01T11:15')
})
