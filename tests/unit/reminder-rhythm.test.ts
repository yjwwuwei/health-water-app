import { describe, expect, it } from 'vitest'
import fixture from '../../contracts/reminder-rhythm.json'
import { decideRhythm, type RhythmInput } from '../../src/core/reminder-rhythm'

describe('REM-01 shared Android/Web decisions', () => {
  for (const { name, override, expected } of fixture.cases) {
    it(name, () => {
      const input = {
        ...fixture.base,
        ...override,
        facts: { ...fixture.base.facts, ...override.facts },
        history: { ...fixture.base.history, ...override.history },
      }
      expect(decideRhythm(input as RhythmInput)).toEqual(expected)
    })
  }
})
