import { validDate } from './dates'
import { offsetMinutes } from './drink-contract'

export function wallTime(at: number, zone: string) {
  return new Date(at + offsetMinutes(at, zone) * 60000).toISOString().slice(0, 16)
}
export function wallTimeChoices(input: string, zone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(input) || !validDate(input.slice(0, 10)))
    return []
  const wall = Date.parse(input + 'Z')
  // Sample both sides of a transition, then round-trip each candidate through its actual zone.
  const offsets = new Set([-1, 0, 1].map((day) => offsetMinutes(wall + day * 86400000, zone)))
  return [...offsets]
    .map((offset) => ({ offset, at: wall - offset * 60000 }))
    .filter(({ at }) => wallTime(at, zone) === input)
    .sort((a, b) => a.at - b.at)
}
export function resolveWallTime(input: string, zone: string, selected?: string) {
  const choices = wallTimeChoices(input, zone)
  if (!choices.length) throw new Error('该时区没有这个当地时刻，请修正时间')
  if (choices.length === 1) return choices[0].at
  const chosen = choices.find((c) => String(c.offset) === selected)
  if (!chosen) throw new Error('这个当地时刻出现两次，请选择时区偏移')
  return chosen.at
}
export function offsetLabel(offset: number) {
  const absolute = Math.abs(offset)
  return (
    'UTC' +
    (offset < 0 ? '−' : '+') +
    String(Math.floor(absolute / 60)).padStart(2, '0') +
    ':' +
    String(absolute % 60).padStart(2, '0')
  )
}
