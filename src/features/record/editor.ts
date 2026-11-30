import { localDate } from '../../core/dates'
import type { Entity } from '../../core/types'
export type Editor = {
  entity?: Entity
  amount: string
  time: string
  originalTime?: string
  source: 'manual' | 'pose'
}
export function inputTime(time = Date.now()) {
  const d = new Date(time)
  return `${localDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
