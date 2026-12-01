import { wallTime } from '../../core/wall-time'
import type { KnownBeverage } from '../../core/drink-contract'
import type { Entity } from '../../core/types'
export type Editor = {
  entity?: Entity
  beverage?: KnownBeverage
  amount: string
  time: string
  originalTime?: string
  timeZone?: string
  offsetChoice?: string
  source: 'manual' | 'pose'
}
export function inputTime(time = Date.now(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  return wallTime(time, zone)
}
