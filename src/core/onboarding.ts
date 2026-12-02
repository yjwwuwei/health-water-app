import type { CupTemplate, ProfileBinding } from './drink-contract'
import type { ReminderConfig } from './types'
import { equal } from './backup'

export const onboardingBirthKey = 'onboarding:v1:new-database'
export const onboardingKey = 'onboarding:v1:guest'
export type HabitStep = 'cup' | 'goal' | 'reminder'
export interface HabitProgress {
  revision: number
  step: HabitStep | 'finished'
  closed: boolean
  last?: { id: string; signature: string }
}
export interface HabitView {
  binding: ProfileBinding
  ledgerId: string
  revision: number
  imports: number
  step: HabitStep
  invite: boolean
  date: string
  cups: CupTemplate[]
  goal: { date: string; amountMl: number } | null
  goalTombstone: boolean
  planManaged?: boolean
  medicalHold?: boolean
  goalRecordedMl?: number
  goalZone?: string
  remindersStored: boolean
  reminders: ReminderConfig
}
export type HabitChoice =
  | { kind: 'skip'; step: HabitStep }
  | { kind: 'finish' }
  | { kind: 'cup'; cupId: string }
  | { kind: 'custom'; label: string; capacityMl: number }
  | { kind: 'goal'; amountMl: number; date: string }
  | { kind: 'enable' }
export const sameReminder = (a: ReminderConfig, b: ReminderConfig) =>
  a.enabled === b.enabled &&
  a.start === b.start &&
  a.end === b.end &&
  a.intervalMinutes === b.intervalMinutes &&
  a.revision === b.revision &&
  equal(a.guard ?? null, b.guard ?? null) &&
  equal(a.rhythm ?? null, b.rhythm ?? null)
