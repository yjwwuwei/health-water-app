import { canonical, fields, sha256 } from './backup'
import { validateLocalBackup, type LocalBackup } from './drink-contract'
import { timeline, validateJournal, type PlanRevision } from './plans'
import type { GoalPolicy } from './types'

export type PlanBackup = Omit<LocalBackup, 'version' | 'schemaVersion'> & {
  version: 5
  schemaVersion: 5
  planRevisions: PlanRevision[]
}
export async function validatePlanBackup(header: Record<string, unknown>): Promise<PlanBackup> {
  fields(
    header,
    'format version schemaVersion scope profile exportedAt entities cups details restorations planRevisions sha256',
  )
  const { sha256: hash, planRevisions, ...common } = header
  if (common.version !== 5 || common.schemaVersion !== 5 || common.profile !== 'guest')
    throw new Error('不支持此目标计划备份')
  if (hash !== (await sha256(canonical({ ...common, planRevisions })))) throw new Error('备份完整性校验失败')
  const journal = validateJournal(planRevisions)
  const facts = validateLocalBackup({ ...common, version: 4, schemaVersion: 4 })
  const legacy = facts.entities.filter((e): e is GoalPolicy => e.kind === 'goal')
  assertPlanDates(legacy, journal)
  return { ...facts, version: 5, schemaVersion: 5, planRevisions: journal }
}
export function assertPlanDates(legacy: GoalPolicy[], journal: PlanRevision[]) {
  const dates = new Set(legacy.map((g) => g.date))
  const plans = timeline(legacy, journal)
  if (plans.some((p) => p.scope !== 'v3-total' && dates.has(p.date)))
    throw new Error('计划与旧同日目标或墓碑冲突')
  return plans
}
