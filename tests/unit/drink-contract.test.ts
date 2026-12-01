import { expect, it } from 'vitest'
import history from '../../contracts/v3-history.json'
import { parseBackup } from '../../src/core/validation'
import {
  entryFacts,
  goalFacts,
  parseLocalBackup,
  parseMl,
  validateCommand,
  type RecordDrinkCommand,
} from '../../src/core/drink-contract'

it('maps v3 facts without inventing a drink, a time, or a goal scope', () => {
  const { entities } = parseBackup(JSON.stringify(history))
  const [e, legacy, goal] = entities
  if (e.kind !== 'entry' || goal.kind !== 'goal') throw Error('invalid fixture')
  expect(entryFacts(e)).toMatchObject({
    id: 'old-drink',
    revision: 3,
    deleted: true,
    localDate: '2024-02-29',
    utcOffsetMinutes: -480,
    beverage: 'legacy-unspecified',
    cup: null,
    commandId: null,
    recordedAt: null,
  })
  expect(legacy).toEqual(history.entities[1])
  expect(legacy).not.toHaveProperty('occurredAt')
  expect(goalFacts(goal)).toMatchObject({
    scope: 'v3-total',
    effectiveFromLocalDate: '2024-03-01',
    revision: 2,
  })
})
it('validates integer input, zone, clock, origin and owner at the command boundary', () => {
  const time = Date.UTC(2024, 1, 29)
  const valid: RecordDrinkCommand = {
    commandId: 'cmd-1',
    ownerProfileId: 'guest',
    profileGeneration: 1,
    amountMl: 250,
    occurredAt: time,
    timeZone: 'Asia/Shanghai',
    beverage: 'water',
    cup: null,
    source: 'manual',
  }
  expect(() => validateCommand(valid, time)).not.toThrow()
  for (const amountMl of [0, -1, 0.5, NaN, Infinity, 100001])
    expect(() => validateCommand({ ...valid, amountMl }, time)).toThrow()
  for (const raw of ['', '1e2', '1,5', '250 mL', '2.5', 'Infinity']) expect(() => parseMl(raw)).toThrow()
  for (const patch of [
    { timeZone: 'Nowhere/Here' },
    { occurredAt: time + 60001 },
    { profileGeneration: 0 },
    { commandId: '../' },
  ])
    expect(() => validateCommand({ ...valid, ...patch }, time)).toThrow()
})
it('validates a bounded single-profile v4 envelope and its references', () => {
  const backup = {
    ...history,
    version: 4,
    schemaVersion: 4,
    scope: 'single-profile',
    profile: 'guest',
    details: [],
    cups: [],
  }
  expect(parseLocalBackup(JSON.stringify(backup)).entities).toHaveLength(3)
  for (const patch of [
    { profile: 'user:A' },
    { details: [{ entityId: 'missing' }] },
    { entities: [...history.entities, ...history.entities] },
  ])
    expect(() => parseLocalBackup(JSON.stringify({ ...backup, ...patch }))).toThrow()
})
