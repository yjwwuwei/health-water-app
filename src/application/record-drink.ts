import type { CupSnapshot, KnownBeverage, ProfileBinding, RecordDrinkCommand } from '../core/drink-contract'
import { cupSnapshot } from '../core/drink-contract'

export function createDrinkCommand(
  binding: ProfileBinding,
  amountMl: number,
  options: {
    cup?: CupSnapshot
    beverage?: KnownBeverage
    occurredAt?: number
    source?: 'manual' | 'pose'
    timeZone?: string
  } = {},
): RecordDrinkCommand {
  return {
    ...binding,
    commandId: crypto.randomUUID(),
    amountMl,
    occurredAt: options.occurredAt ?? Date.now(),
    timeZone: options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    source: options.source ?? 'manual',
    cup: options.cup ? cupSnapshot(options.cup) : null,
    beverage: options.beverage ?? options.cup?.beverage ?? 'water',
  }
}
