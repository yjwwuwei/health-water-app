import { localDate, positiveMl } from './dates'
import type { DrinkEntry, Entity, GoalPolicy, Profile } from './types'
import { validateEntity } from './validation'
import { boundedJson, checkEntityFields, fields } from './backup'

export const beverageNames = {
  water: '白水',
  sparkling: '气泡水',
  tea: '茶',
  coffee: '咖啡',
  milk: '奶类',
  other: '其他非酒精饮品',
  'legacy-unspecified': '旧记录 · 饮品未知',
} as const
export type Beverage = keyof typeof beverageNames
export type KnownBeverage = Exclude<Beverage, 'legacy-unspecified'>
export interface CupSnapshot {
  id: string
  label: string
  capacityMl: number
  beverage: KnownBeverage
  beverageLabel?: string
  icon: 'glass' | 'mug' | 'bottle'
}
export interface CupTemplate extends CupSnapshot {
  favorite: boolean
  sortOrder: number
  archivedAt: number | null
}
export interface ProfileBinding {
  ownerProfileId: Profile
  profileGeneration: number
}
export interface RecordDrinkCommand extends ProfileBinding {
  commandId: string
  occurredAt: number
  timeZone: string
  amountMl: number
  beverage: KnownBeverage
  cup: CupSnapshot | null
  source: DrinkEntry['source']
}
export interface BeverageSnapshot {
  id: KnownBeverage
  label: string
  version: 1
  caffeineMg: null
  sugarG: null
  estimateSource: null
}
export function snapshotBeverage(id: KnownBeverage, label: string = beverageNames[id]): BeverageSnapshot {
  validBeverage(id)
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 32)
    throw new Error('饮品名称需要 1–32 个字符')
  return { id, label: label.trim(), version: 1, caffeineMg: null, sugarG: null, estimateSource: null }
}
export interface EntryDetails {
  entityId: string
  commandId: string
  recordedAt: number
  utcOffsetMinutes: number
  beverage: KnownBeverage
  beverageSnapshot?: BeverageSnapshot
  cup: CupSnapshot | null
}
export interface LocalBackup {
  format: 'health-water'
  version: 4
  schemaVersion: 4
  restorations?: { entityId: string; originalId: string }[]
  scope: 'single-profile'
  profile: Profile
  exportedAt: string
  entities: Entity[]
  details: EntryDetails[]
  cups: CupTemplate[]
}
export function parseMl(value: string) {
  if (!/^\d+$/.test(value.trim())) throw new Error('请输入整数毫升数')
  return positiveMl(Number(value))
}
function identifier(id: string) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)) throw new Error('标识无效')
}
function validBeverage(value: unknown) {
  if (typeof value !== 'string' || !Object.hasOwn(beverageNames, value) || value === 'legacy-unspecified')
    throw new Error('请选择饮品')
}
function timestamp(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 8640000000000000) throw new Error('时间无效')
}
export function offsetMinutes(at: number, timeZone: string) {
  if (!Number.isSafeInteger(at) || Math.abs(at) > 8640000000000000) throw new Error('时间无效')
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 80) throw new Error('时区无效')
  const parts = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' }).formatToParts(at)
  const value = parts.find((p) => p.type === 'timeZoneName')!.value
  if (value === 'GMT') return 0
  const match = /^GMT([+-])(\d{2}):(\d{2})(?::\d{2})?$/.exec(value)
  if (!match) throw new Error('无法确定时区偏移')
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]))
}
export function cupSnapshot(cup: CupSnapshot): CupSnapshot {
  identifier(cup.id)
  if (typeof cup.label !== 'string' || !cup.label.trim() || cup.label.trim().length > 32)
    throw new Error('杯名需要 1–32 个字符')
  positiveMl(cup.capacityMl)
  validBeverage(cup.beverage)
  if (!['glass', 'mug', 'bottle'].includes(cup.icon)) throw new Error('杯型图标无效')
  return {
    id: cup.id,
    label: cup.label.trim(),
    ...(cup.beverageLabel !== undefined
      ? { beverageLabel: snapshotBeverage(cup.beverage, cup.beverageLabel).label }
      : {}),
    capacityMl: cup.capacityMl,
    beverage: cup.beverage,
    icon: cup.icon,
  }
}
export function validateCup(cup: CupTemplate): CupTemplate {
  const snapshot = cupSnapshot(cup)
  if (cup.archivedAt !== null) timestamp(cup.archivedAt)
  if (!Number.isSafeInteger(cup.sortOrder) || cup.sortOrder < 0 || typeof cup.favorite !== 'boolean')
    throw new Error('杯型设置无效')
  return { ...snapshot, favorite: cup.favorite, sortOrder: cup.sortOrder, archivedAt: cup.archivedAt }
}
export function validateCommand(command: RecordDrinkCommand, now = Date.now()) {
  identifier(command.commandId)
  if (
    !/^(guest|user:[^/]+)$/.test(command.ownerProfileId) ||
    !Number.isSafeInteger(command.profileGeneration) ||
    command.profileGeneration < 1
  )
    throw new Error('记录资料无效')
  positiveMl(command.amountMl)
  timestamp(command.occurredAt)
  offsetMinutes(command.occurredAt, command.timeZone)
  if (command.occurredAt > now + 60000) throw new Error('饮水时间不能在未来')
  if (!['manual', 'pose'].includes(command.source)) throw new Error('记录来源无效')
  validBeverage(command.beverage)
  if (command.cup !== null) cupSnapshot(command.cup)
}
export function entryFacts(entry: DrinkEntry, details?: EntryDetails) {
  return {
    id: entry.id,
    revision: entry.version,
    deleted: entry.deleted,
    localDate: entry.date,
    occurredAt: entry.occurredAt,
    timeZone: entry.timeZone,
    utcOffsetMinutes: offsetMinutes(entry.occurredAt, entry.timeZone),
    recordedAt: details?.recordedAt ?? null,
    commandId: details?.commandId ?? null,
    beverage: details?.beverage ?? 'legacy-unspecified',
    cup: details?.cup ?? null,
  } as const
}
export function goalFacts(goal: GoalPolicy) {
  return {
    id: goal.id,
    revision: goal.version,
    effectiveFromLocalDate: goal.date,
    goalMl: goal.amountMl,
    scope: 'v3-total' as const,
    deleted: goal.deleted,
  }
}
export function parseLocalBackup(raw: string): LocalBackup {
  return validateLocalBackup(boundedJson(raw))
}
export function validateLocalBackup(header: Record<string, unknown>): LocalBackup {
  const b = header as unknown as LocalBackup
  fields(b, 'format version schemaVersion scope profile exportedAt entities details cups restorations sha256')
  if (
    b?.format !== 'health-water' ||
    b.version !== 4 ||
    b.schemaVersion !== 4 ||
    b.scope !== 'single-profile' ||
    typeof b.profile !== 'string' ||
    !/^(guest|user:[^/]+)$/.test(b.profile) ||
    typeof b.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(b.exportedAt)) ||
    (b.restorations !== undefined && !Array.isArray(b.restorations)) ||
    !Array.isArray(b.entities) ||
    !Array.isArray(b.cups) ||
    !Array.isArray(b.details)
  )
    throw new Error('不支持此本地备份格式')
  const entities = b.entities.map((e) => {
    checkEntityFields(e)
    return validateEntity(e)
  })
  const byId = new Map(entities.map((e) => [e.id, e]))
  if (byId.size !== entities.length || entities.some((e) => e.profile !== b.profile))
    throw new Error('备份包含重复 ID 或多个资料')
  const cupFields = 'id label capacityMl beverage beverageLabel icon'
  const cups = b.cups.map((c) => {
    fields(c, cupFields + ' favorite sortOrder archivedAt')
    return validateCup(c)
  })
  const seen = new Set<string>(),
    commands = new Set<string>()
  const details = b.details.map((detail) => {
    fields(detail, 'entityId commandId recordedAt utcOffsetMinutes beverage beverageSnapshot cup')
    if (detail.cup !== null) fields(detail.cup, cupFields)
    if (detail.beverageSnapshot !== undefined)
      fields(detail.beverageSnapshot, 'id label version caffeineMg sugarG estimateSource')
    const e = byId.get(detail.entityId)
    if (e?.kind !== 'entry' || seen.has(e.id) || commands.has(detail.commandId))
      throw new Error('记录快照归属无效')
    seen.add(e.id)
    commands.add(detail.commandId)
    identifier(detail.commandId)
    timestamp(detail.recordedAt)
    validBeverage(detail.beverage)
    if (
      detail.utcOffsetMinutes !== offsetMinutes(e.occurredAt, e.timeZone) ||
      localDate(e.occurredAt, e.timeZone) !== e.date
    )
      throw new Error('记录偏移与保存时区不一致')
    const snapshot = detail.beverageSnapshot
    if (
      snapshot &&
      (snapshot.version !== 1 ||
        typeof snapshot.label !== 'string' ||
        snapshot.id !== detail.beverage ||
        snapshot.caffeineMg !== null ||
        snapshot.sugarG !== null ||
        snapshot.estimateSource !== null)
    )
      throw new Error('不支持该饮品估算格式')
    return {
      entityId: e.id,
      commandId: detail.commandId,
      recordedAt: detail.recordedAt,
      utcOffsetMinutes: detail.utcOffsetMinutes,
      beverage: detail.beverage,
      ...(snapshot ? { beverageSnapshot: snapshotBeverage(detail.beverage, snapshot.label) } : {}),
      cup: detail.cup === null ? null : cupSnapshot(detail.cup),
    }
  })
  if (new Set(cups.map((c) => c.id)).size !== cups.length) throw new Error('备份包含重复杯型')
  const restored = new Set<string>(),
    originals = new Set<string>()
  const restorations = b.restorations?.map((link) => {
    fields(link, 'entityId originalId')
    const target = byId.get(link.entityId),
      original = byId.get(link.originalId)
    if (
      !target ||
      !original?.deleted ||
      original.kind !== target.kind ||
      original.id === target.id ||
      restored.has(target.id) ||
      originals.has(original.id)
    )
      throw new Error('恢复记录关联无效')
    restored.add(target.id)
    originals.add(original.id)
    return { entityId: target.id, originalId: original.id }
  })
  // A recovered record may subsequently be deleted and recovered again. Such chains are acyclic.
  const next = new Map(restorations?.map((link) => [link.originalId, link.entityId]))
  const checked = new Set<string>()
  for (const start of next.keys()) {
    const path = new Set<string>()
    let id: string | undefined = start
    while (id && !checked.has(id)) {
      if (path.has(id)) throw new Error('恢复关联存在循环')
      path.add(id)
      id = next.get(id)
    }
    for (const id of path) checked.add(id)
  }
  return {
    format: 'health-water',
    version: 4,
    schemaVersion: 4,
    scope: 'single-profile',
    profile: b.profile,
    exportedAt: b.exportedAt,
    entities,
    cups,
    details,
    ...(restorations?.length ? { restorations } : {}),
  }
}
