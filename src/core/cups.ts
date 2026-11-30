import type { CupTemplate } from './drink-contract'

export const starterCups: CupTemplate[] = [
  {
    id: 'small-glass',
    label: '小玻璃杯',
    capacityMl: 100,
    beverage: 'water',
    icon: 'glass',
    favorite: true,
    sortOrder: 0,
    archivedAt: null,
  },
  {
    id: 'daily-mug',
    label: '日常马克杯',
    capacityMl: 250,
    beverage: 'water',
    icon: 'mug',
    favorite: true,
    sortOrder: 1,
    archivedAt: null,
  },
  {
    id: 'water-bottle',
    label: '随行水瓶',
    capacityMl: 500,
    beverage: 'water',
    icon: 'bottle',
    favorite: true,
    sortOrder: 2,
    archivedAt: null,
  },
]
export function portionMl(capacity: number, divisor: number) {
  return Math.round(capacity / divisor)
}
