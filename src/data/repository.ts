import { recentRows, type JournalRow, type JournalRequest, type JournalView } from '../core/reminder-journal'
import { rhythmDevice, withWriteFence } from '../platform/rhythm'
import { writeResult } from '../core/storage-health'
import { withPendingWrite } from '../platform/update-activity'
import { BootAttempt } from '../core/startup'
import { ReminderScopeChanged, LedgerProtocolError, LedgerIdentityError } from '../core/error'
import { readReminderView, storeRhythm, type ReminderView } from './reminder-rhythm'
import { validGuard, type Rhythm } from '../core/reminder-rhythm'
import { medicalHold, evaluate, policyOn, type PlanCommand, type PlanPreview } from '../core/plans'
import { validatePlanBackup, type PlanBackup } from '../core/plan-backup'
import { canonical, equal } from '../core/backup'
import {
  planKey,
  readPlans,
  dayAmounts,
  planDay,
  readJournal,
  previewPlan,
  applyPlan,
  checkPlan,
} from './goal-plans'
import { withMedicalSilence } from '../application/medical-reminders'
import { nativeAndroid } from '../platform/reminders'
import { importReceipt } from './backup-plan'
import { sameReminder, type HabitChoice, type HabitView } from '../core/onboarding'
import { habitView, newGuestDatabase, saveHabit } from './onboarding'
import type { ReminderConfig } from '../core/types'
import {
  boundedJson,
  backupRows,
  checkEntityFields,
  fields,
  sha256,
  type CheckedImport,
  type ImportPoint,
  type ImportPolicy,
  type RestoreImpact,
} from '../core/backup'
import { planImport, pointPrefix } from './backup-plan'
import {
  applyImport,
  checkBackupOwner,
  previewRestore,
  restorePoint,
  type BackupWrites,
} from './backup-transactions'
import { buildCsv } from './backup-csv'
import {
  readCups,
  readDetails,
  readRecoveries,
  recoveryKey,
  cupKey,
  detailKey,
  receiptKey,
  checksum,
} from './local-details'
import {
  parseLocalBackup,
  validateLocalBackup,
  validateCup,
  type CupTemplate,
  type LocalBackup,
} from '../core/drink-contract'
import type { RepositoryPort, EditReceipt } from '../application/repository-port'
import {
  cupSnapshot,
  snapshotBeverage,
  offsetMinutes,
  validateCommand,
  type EntryDetails,
  type ProfileBinding,
  type RecordDrinkCommand,
} from '../core/drink-contract'
import type { IDBPDatabase, IDBPTransaction } from 'idb'
import { localDate, positiveMl, shiftDate, validDate } from '../core/dates'
import type { HistoryCursor, HistoryCommand, HistoryPreview, HistoryRow, SnapshotInfo } from '../core/history'
import {
  commandSignature,
  historyReceiptKey,
  prepareHistory,
  summaryPrefix,
  updateDetailOffset,
  writeHistorySnapshot,
} from './history-corrections'
import type { Backup, Conflict, DaySummary, DrinkEntry, Entity, Profile, SyncOperation } from '../core/types'
import { isAccount } from '../core/types'
import { checkBackupSize, parseBackup, validateEntity } from '../core/validation'
import { openWaterDB, profileRange, stores, type WaterDB } from './database'
import { convertLegacy, readLegacy, type LegacySnapshot } from './migration'
type Tx = IDBPTransaction<WaterDB, typeof stores, 'readwrite'>
const keyFor = (p: Profile, date: string) => `${p}|${date}`
const sameContent = (a: Entity, b: Entity) =>
  JSON.stringify(validateEntity({ ...a, version: 1, updatedAt: 0 })) ===
  JSON.stringify(validateEntity({ ...b, version: 1, updatedAt: 0 }))
export class Repository implements RepositoryPort {
  private connection?: ReturnType<typeof openWaterDB>
  private obsolete = false
  get db() {
    return this.connect()
  }
  private connect(boot?: BootAttempt) {
    if (this.obsolete)
      return Promise.reject<IDBPDatabase<WaterDB>>(new DOMException('数据库版本已变化', 'VersionError'))
    if (this.connection) return this.connection
    const opening: ReturnType<typeof openWaterDB> = openWaterDB(this.name, this.localEdition, boot, () => {
      if (this.connection !== opening) return
      this.obsolete = true
      window.dispatchEvent(new Event('water-storage-version'))
    })
      .then((db) => {
        if (boot?.signal.aborted) {
          db.close()
          boot.signal.throwIfAborted()
        }
        return db
      })
      .catch((error) => {
        if (this.connection === opening) this.connection = undefined
        throw error
      })
    this.connection = opening
    boot?.signal.addEventListener(
      'abort',
      () => {
        if (this.connection === opening) this.connection = undefined
        void opening.then(
          (db) => db.close(),
          () => {},
        )
      },
      { once: true },
    )
    return opening
  }
  private journalDegraded = false
  private initPromise?: Promise<void>
  private initOwner?: BootAttempt
  private listeners = new Set<() => void>()
  private channel?: BroadcastChannel
  constructor(
    private readonly name?: string,
    readonly localEdition = false,
  ) {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.channel = new BroadcastChannel(name ?? 'health-water-v3')
      this.channel.onmessage = () => this.emit(false)
    }
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private emit(broadcast = true) {
    this.listeners.forEach((fn) => fn())
    if (broadcast) this.channel?.postMessage('changed')
  }
  async close() {
    this.channel?.close()
    ;(await this.db).close()
  }
  initialize(snapshot?: LegacySnapshot, requested?: BootAttempt): Promise<void> {
    if (this.initPromise && !this.initOwner?.signal.aborted && (!requested || requested === this.initOwner))
      return this.initPromise
    const boot = requested ?? new BootAttempt(0, () => {})
    this.initOwner?.stop()
    // A standalone reader can open the repository before the UI mounts. A new lifecycle must
    // capture its own binding and have a connection it can retire, including after a failed open.
    const previous = this.connection
    this.connection = undefined
    if (previous)
      void previous.then(
        (db) => db.close(),
        () => {},
      )
    this.initOwner = boot
    this.obsolete = false
    boot.phase('open')
    const opening = this.connect(boot)
      .then(async (db) => {
        boot.phase('identity')
        boot.expectedBinding = ((await db.get('meta', this.bindingKey))?.value as ProfileBinding) ?? null
        await this.checkIdentity(boot)
        boot.phase('migration')
        await this.migrate(snapshot, true, boot)
      })
      .catch((error) => {
        if (this.initPromise === opening) this.initPromise = undefined
        if (!boot?.signal.aborted) {
          // A failing optional bridge must not hide the storage error from the startup screen.
          void withWriteFence(
            true,
            async () => {},
            async () => {
              boot?.signal.throwIfAborted()
            },
          ).catch(() => {})
        }
        throw error
      })
    this.initPromise = opening
    return opening
  }
  // Only an opaque install ID is kept outside IDB. No drink facts or queue live there.
  private async checkIdentity(boot?: BootAttempt) {
    boot?.signal.throwIfAborted()
    if (!this.localEdition) {
      if (await (await this.db).getKey('meta', 'rhythm:original'))
        throw new LedgerProtocolError('rhythmProtocol')
      if (await (await this.db).getKey('meta', planKey)) throw new LedgerProtocolError('planProtocol')
      return
    }
    const db = await this.db
    const outsideKey = 'health-water:identity:' + db.name
    let known: string | null
    try {
      known = localStorage.getItem(outsideKey)
    } catch {
      return
    }
    const tx = db.transaction('meta', 'readwrite', { durability: 'strict' })
    boot?.protect(tx)
    const inside = (await tx.store.get('vnext:identity'))?.value
    if (known && inside !== known) {
      await tx.done
      throw new LedgerIdentityError()
    }
    const id = typeof inside === 'string' ? inside : crypto.randomUUID()
    if (!inside) await tx.store.put({ key: 'vnext:identity', value: id })
    await tx.done
    try {
      if (!boot?.signal.aborted) localStorage.setItem(outsideKey, id)
    } catch {
      /* Storage policies can independently disable this diagnostic. */
    }
  }
  private async backupBinding(profile: Profile) {
    if (profile !== 'guest') throw new Error('本地备份仅支持当前游客资料')
    return this.setting<ProfileBinding>(this.bindingKey, { ownerProfileId: profile, profileGeneration: 0 })
  }
  async previewRecoveryFile(raw: string) {
    const preview = await this.prepareBackup(await this.backupBinding('guest'), raw, 'keep')
    if (preview.version === 3) throw new Error('请选择完整 v4 或 v5 备份')
    return preview
  }
  async recoverLocalBackup(raw: string, preview?: CheckedImport) {
    if (!this.localEdition) throw new Error('需要本地开发版')
    const source = await this.importSource('guest', raw)
    if (source.version === 3) throw new Error('请选择完整 v4 或 v5 备份')
    const checked = preview ?? (await this.previewRecoveryFile(raw))
    if (checked.command.policy !== 'keep') throw new Error('异常恢复需保留本机冲突版本')
    const restoredIdentity = checked.command.ledgerId ?? crypto.randomUUID()
    await this.applyCheckedBackup(checked, raw, restoredIdentity)
    // The original identity, import point, receipt and rows are all settled before acknowledging outside IDB.
    try {
      localStorage.setItem('health-water:identity:' + (await this.db).name, restoredIdentity)
    } catch {
      /* Storage policy can disable the separate diagnostic. */
    }
  }
  private async migrate(snapshot?: LegacySnapshot, normalBoot = false, boot?: BootAttempt) {
    boot?.signal.throwIfAborted()
    const db = await this.db
    if (await db.get('meta', 'migration-v3')) return
    const raw = snapshot ?? (await readLegacy(boot))
    boot?.signal.throwIfAborted()
    const newLocal =
      this.localEdition && !raw.records.length && !raw.settings.length && raw.localStorage === null
    const { entities, differences } = convertLegacy(raw, Date.now(), newLocal ? null : 2000)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(raw)))
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(
      '',
    )
    const tx = db.transaction(stores, 'readwrite', { durability: 'strict' })
    boot?.protect(tx)
    // A second tab may have completed migration while this tab read the old database.
    if (await tx.objectStore('meta').get('migration-v3')) {
      await tx.done
      return
    }
    const freshGuest = normalBoot && newLocal && !raw.existingEmptyDatabase && (await newGuestDatabase(tx))
    if (!(await tx.objectStore('backups').getKey('pre-v3')))
      await tx.objectStore('backups').put({ id: 'pre-v3', createdAt: Date.now(), payload: raw })
    for (const e of entities)
      if (!(await tx.objectStore('entities').getKey([e.profile, e.id])))
        await tx.objectStore('entities').put(e)
    for (const date of new Set(entities.map((e) => e.date))) await this.recalculate(tx, 'guest', date)
    await tx.objectStore('meta').put({ key: 'migration-differences', value: differences })
    await tx.objectStore('meta').put({
      key: 'migration-v3',
      value: {
        completedAt: Date.now(),
        count: entities.length,
        fingerprint,
        ...(freshGuest ? { freshGuest: true } : {}),
      },
    })
    await tx.done
    this.emit()
  }
  async setting<T>(key: string, fallback: T): Promise<T> {
    return ((await (await this.db).get('meta', key))?.value as T | undefined) ?? fallback
  }
  async webJournal(profile: Profile, request: JournalRequest, entry?: JournalRow): Promise<JournalView> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request.scope))
    const ownerKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const tx = (await this.db).transaction('meta', 'readwrite')
    const [binding, identity, saved, config] = await Promise.all([
      tx.store.get(this.bindingKey),
      tx.store.get('vnext:identity'),
      tx.store.get('reminder:journal'),
      tx.store.get('reminders'),
    ])
    const owner = binding?.value as ProfileBinding | undefined
    const scope = [this.bindingKey, identity?.value ?? 'legacy', profile, owner?.profileGeneration].join('/')
    if (!owner || owner.ownerProfileId !== profile || request.scope !== scope) throw new Error('资料已切换')
    const previous = saved?.value as
      (JournalView & { ownerKey: string; id?: string; signature?: string }) | undefined
    const log: NonNullable<typeof previous> =
      previous?.ownerKey === ownerKey
        ? previous
        : { ownerKey, rows: [], enabled: true, revision: 0, degraded: false }
    const now = Date.now()
    const rows = Array.isArray(log.rows) ? recentRows(log.rows, now) : []
    let changed = rows.length !== log.rows?.length
    log.rows = rows
    if (entry && log.enabled) {
      log.rows = recentRows([...rows, entry], now)
      changed = true
    }
    if (request.op !== 'read') {
      if (request.generation !== ((config?.value as ReminderConfig | undefined)?.revision ?? 0))
        throw new Error('配置已变化，请重读')
      const signature = JSON.stringify([request.op, request.revision, request.generation])
      if (!request.id || !/^[a-zA-Z0-9_-]{1,100}$/.test(request.id)) throw new Error('日志命令标识无效')
      if (request.id === log.id) {
        if (signature !== log.signature) throw new Error('日志标识重复且内容不同')
      } else {
        if (request.revision !== log.revision) throw new Error('日志设置已变化，请重读')
        if (request.op === 'clear') log.rows = []
        else log.enabled = request.op === 'enable'
        log.revision++
        log.id = request.id
        log.signature = signature
        changed = true
      }
    }
    if (changed) await tx.store.put({ key: 'reminder:journal', value: log })
    await tx.done
    if (changed) this.journalDegraded = false
    return { rows: log.rows, enabled: log.enabled, revision: log.revision, degraded: this.journalDegraded }
  }

  private async logWebConfig(view: ReminderView, generation: number) {
    if (rhythmDevice || !this.localEdition) return
    // The preference transaction has already committed. This disposable copy can fail independently.
    try {
      await this.webJournal(
        view.binding.ownerProfileId,
        { scope: view.facts.scope, generation, op: 'read' },
        { at: Date.now(), event: 'config', reason: 'SAVED', generation, sent: false },
      )
    } catch {
      this.journalDegraded = true
    }
  }

  async setSetting(key: string, value: unknown) {
    const tx = (await this.db).transaction('meta', 'readwrite', { durability: 'strict' })
    await this.checkEdition(tx)
    await tx.store.put({ key, value })
    await tx.done
    this.emit()
  }
  private async goalIn(
    tx: IDBPTransaction<WaterDB, typeof stores, 'readonly' | 'readwrite'>,
    profile: Profile,
    date: string,
  ): Promise<number | null> {
    let c = await tx
      .objectStore('entities')
      .index('profile-kind-date')
      .openCursor(IDBKeyRange.bound([profile, 'goal', ''], [profile, 'goal', date]), 'prev')
    while (c?.value.deleted) c = await c.continue()
    return c?.value.amountMl ?? null
  }
  private async recalculate(tx: Tx, profile: Profile, date: string) {
    const entries = (await tx.objectStore('entities').index('profile-date').getAll([profile, date])).filter(
      (e) => !e.deleted && e.kind !== 'goal',
    )
    const day: DaySummary = {
      ...(this.localEdition
        ? { amountsVersion: 1 as const, amounts: await dayAmounts(tx, profile, date, entries) }
        : {}),
      key: keyFor(profile, date),
      profile,
      date,
      totalMl: entries.reduce((n, e) => n + e.amountMl, 0),
      entryTotalMl: entries.filter((e) => e.kind === 'entry').reduce((n, e) => n + e.amountMl, 0),
      goalMl: await this.goalIn(tx, profile, date),
      entryCount: entries.filter((e) => e.kind === 'entry').length,
    }
    await tx.objectStore('days').put(day)
  }
  private async put(tx: Tx, entity: Entity, sync = true, changedDates?: Set<string>) {
    await this.checkEdition(tx)
    const e = validateEntity(entity)
    const before = await tx.objectStore('entities').get([e.profile, e.id])
    await tx.objectStore('entities').put(e)
    if (sync && isAccount(e.profile)) {
      const order = Number((await tx.objectStore('meta').get('operation-order'))?.value ?? 0) + 1
      await tx.objectStore('meta').put({ key: 'operation-order', value: order })
      await tx.objectStore('outbox').put({
        id: crypto.randomUUID(),
        order,
        profile: e.profile,
        entityId: e.id,
        baseVersion: before?.version ?? 0,
        entity: e,
        status: 'pending',
      })
    }
    if (changedDates) {
      changedDates.add(e.date)
      if (before) changedDates.add(before.date)
      return
    }
    await this.recalculate(tx, e.profile, e.date)
    if (before && before.date !== e.date) await this.recalculate(tx, e.profile, before.date)
    if (e.kind === 'goal') {
      const days = await tx
        .objectStore('days')
        .index('profile-date')
        .getAll(IDBKeyRange.bound([e.profile, e.date], [e.profile, '\uffff']))
      for (const day of days) await this.recalculate(tx, e.profile, day.date)
    }
  }
  async drainWrites() {
    await (await this.db).transaction(stores, 'readonly').done
  }
  private get bindingKey() {
    return this.localEdition ? 'binding:vnext-local' : 'binding:v3'
  }
  async currentBinding(profile: Profile): Promise<ProfileBinding> {
    const value = await this.setting<ProfileBinding | null>(this.bindingKey, null)
    if (value?.ownerProfileId !== profile) throw new Error('资料已切换，请重新打开当前资料')
    return value
  }
  async bindProfile(profile: Profile, boot?: BootAttempt): Promise<ProfileBinding> {
    boot?.phase('binding')
    const check = (before?: ProfileBinding) => {
      boot?.signal.throwIfAborted()
      if (!boot || equal(before ?? null, boot.expectedBinding ?? null)) return
      // Two first opens can bind the same new guest. A later generation belongs to another session.
      if (!boot.expectedBinding && before?.ownerProfileId === profile && before.profileGeneration === 1)
        return
      throw new ReminderScopeChanged()
    }
    const existing = await this.setting<ProfileBinding | undefined>(this.bindingKey, undefined)
    check(existing)
    if (existing?.ownerProfileId === profile) return existing
    if (rhythmDevice) boot?.phase('fence')
    return withWriteFence(
      true,
      () => this.bindCurrentProfile(profile, boot, check),
      async () => check(await this.setting<ProfileBinding | undefined>(this.bindingKey, undefined)),
    )
  }
  private async bindCurrentProfile(
    profile: Profile,
    boot?: BootAttempt,
    check?: (before?: ProfileBinding) => void,
  ): Promise<ProfileBinding> {
    if (this.localEdition && profile !== 'guest') throw new Error('此本地版本仅支持游客资料')
    const tx = (await this.db).transaction('meta', 'readwrite', { durability: 'strict' })
    await this.checkEdition(tx)
    const before = (await tx.store.get(this.bindingKey))?.value as ProfileBinding | undefined
    boot?.protect(tx)
    check?.(before)
    const binding =
      before?.ownerProfileId === profile
        ? before
        : {
            ownerProfileId: profile,
            profileGeneration: (before?.profileGeneration ?? 0) + 1,
          }
    if (binding !== before) await tx.store.put({ key: this.bindingKey, value: binding })
    await tx.done
    return binding
  }
  private async write<T>(
    action: (tx: Tx) => Promise<T>,
    affectsReminders = true,
    checkOwner?: () => Promise<void>,
  ): Promise<T> {
    return withPendingWrite(() =>
      withWriteFence(affectsReminders, () => this.commitWrite(action), checkOwner),
    )
  }
  private async commitWrite<T>(action: (tx: Tx) => Promise<T>): Promise<T> {
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    // Attach immediately: a failed IDB request also rejects the transaction.
    const done = tx.done
    void done.catch(() => {})
    try {
      await this.checkEdition(tx)
      const value = await action(tx)
      await done
      writeResult({ committed: true })
      this.emit()
      return value
    } catch (error) {
      try {
        tx.abort()
      } catch {
        /* already aborted by IndexedDB */
      }
      await done.catch(() => {})
      writeResult({ error })
      if (this.localEdition) this.emit()
      throw error
    }
  }
  private async checkEdition(tx: { objectStore(name: 'meta'): { getKey(key: string): Promise<unknown> } }) {
    if (!this.localEdition && (await tx.objectStore('meta').getKey('rhythm:original')))
      throw new Error('此账本已保存新版作息，请使用新版游客账本')
    if (!this.localEdition && (await tx.objectStore('meta').getKey(planKey)))
      throw new Error('当前账本使用 v5 计划，请切换新版游客账本')
  }
  async plans(profile: Profile) {
    return readPlans((await this.db).transaction(stores, 'readonly'), profile)
  }
  async evaluateDay(profile: Profile, date: string) {
    const tx = (await this.db).transaction(stores, 'readonly')
    await this.checkEdition(tx)
    return planDay(tx, profile, date)
  }
  async medicalHold() {
    const tx = (await this.db).transaction(stores, 'readonly')
    await this.checkEdition(tx)
    return this.localEdition && medicalHold((await readPlans(tx, 'guest')).plans, localDate())
  }
  async previewPlan(command: PlanCommand) {
    if (!this.localEdition) throw new Error('需要新版游客账本')
    return previewPlan((await this.db).transaction(stores, 'readonly'), command)
  }
  private async policyWrite<T>(
    hold: boolean,
    preflight: (tx: Tx) => Promise<boolean>,
    apply: (tx: Tx) => Promise<T>,
  ) {
    if (!hold) return this.write(apply)
    const off = async (tx: Tx, fallback?: ReminderConfig) => {
      const meta = tx.objectStore('meta')
      const saved = (await meta.get('reminders'))?.value as ReminderConfig | undefined
      if (saved?.enabled || (!saved && fallback))
        await meta.put({
          key: 'reminders',
          value: {
            ...(saved ?? fallback),
            ...(saved?.rhythm ? { revision: (saved.revision ?? 0) + 1 } : {}),
            enabled: false,
          },
        })
    }
    if (!nativeAndroid)
      return this.write(async (tx) => {
        if (await preflight(tx)) await off(tx)
        return apply(tx)
      })
    return withMedicalSilence(
      (baseline) =>
        this.write(async (tx) => {
          if (!(await preflight(tx))) return false
          await off(tx, baseline)
          return true
        }),
      () => this.write(apply),
    )
  }
  async commitPlan(p: PlanPreview) {
    if (!this.localEdition) throw new Error('需要新版游客账本')
    await this.policyWrite(
      p.hold,
      async (tx) => !(await checkPlan(tx, p)).done,
      (tx) => applyPlan(tx, p),
    )
  }
  async record(command: RecordDrinkCommand): Promise<string> {
    return this.write(async (tx) => {
      const meta = tx.objectStore('meta')
      const binding = (await meta.get(this.bindingKey))?.value as ProfileBinding | undefined
      if (
        binding?.ownerProfileId !== command.ownerProfileId ||
        binding?.profileGeneration !== command.profileGeneration
      )
        throw new Error('资料已切换，请在当前资料重新记录')
      const profile = binding.ownerProfileId
      const key = receiptKey(profile, command.commandId)
      const prior = (await meta.get(key))?.value as { entityId: string } | undefined
      if (prior) return prior.entityId
      validateCommand(command)
      const id = crypto.randomUUID()
      const now = Date.now()
      const entry: DrinkEntry = {
        id,
        profile,
        kind: 'entry',
        amountMl: command.amountMl,
        occurredAt: command.occurredAt,
        date: localDate(command.occurredAt, command.timeZone),
        timeZone: command.timeZone,
        source: command.source,
        version: 1,
        updatedAt: now,
        deleted: false,
      }
      if (this.localEdition) {
        const details: EntryDetails = {
          entityId: id,
          commandId: command.commandId,
          recordedAt: now,
          utcOffsetMinutes: offsetMinutes(command.occurredAt, command.timeZone),
          beverage: command.beverage,
          beverageSnapshot: snapshotBeverage(command.beverage, command.cup?.beverageLabel),
          cup: command.cup ? cupSnapshot(command.cup) : null,
        }
        await meta.put({ key: detailKey(profile, id), value: details })
      }
      await this.put(tx, entry)
      await meta.put({ key, value: { entityId: id, createdAt: now } })
      return id
    })
  }
  async add(
    profile: Profile,
    amountMl: number,
    occurredAt = Date.now(),
    source: DrinkEntry['source'] = 'manual',
    id: string = crypto.randomUUID(),
  ): Promise<string> {
    positiveMl(amountMl)
    if (!Number.isFinite(occurredAt) || occurredAt < 0 || occurredAt > Date.now() + 60000)
      throw new Error('饮水时间不能在未来')
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    if (!(await tx.objectStore('entities').get([profile, id]))) {
      await this.put(tx, {
        id,
        profile,
        kind: 'entry',
        amountMl,
        occurredAt,
        date: localDate(occurredAt),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        source,
        version: 1,
        updatedAt: Date.now(),
        deleted: false,
      })
    }
    await tx.done
    this.emit()
    return id
  }
  async edit(
    profile: Profile,
    id: string,
    amountMl: number,
    occurredAt?: number,
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
    expectedVersion?: number,
  ): Promise<EditReceipt> {
    positiveMl(amountMl)
    if (
      occurredAt !== undefined &&
      (!Number.isSafeInteger(occurredAt) || occurredAt < 0 || occurredAt > Date.now() + 60000)
    )
      throw new Error('饮水时间无效')
    return this.write(async (tx) => {
      const before = await tx.objectStore('entities').get([profile, id])
      if (!before || before.deleted || before.kind === 'goal') throw new Error('记录已不存在，请刷新后重试')
      if (expectedVersion !== undefined && before.version !== expectedVersion)
        throw new Error('记录已变更，请重新打开编辑器')
      const next = { ...before, amountMl, version: before.version + 1, updatedAt: Date.now() }
      if (next.kind === 'entry' && occurredAt !== undefined && occurredAt !== next.occurredAt) {
        next.occurredAt = occurredAt
        next.timeZone = zone
        next.date = localDate(occurredAt, zone)
      }
      await this.put(tx, next)
      return { before, afterVersion: next.version }
    })
  }
  async undoEdit(profile: Profile, receipt: EditReceipt) {
    await this.write(async (tx) => {
      const before = validateEntity(receipt.before)
      const current = await tx.objectStore('entities').get([profile, before.id])
      if (
        before.profile !== profile ||
        before.deleted ||
        !current ||
        current.deleted ||
        current.version !== receipt.afterVersion ||
        before.version + 1 !== current.version
      )
        throw new Error('记录已再次变更，请查看当前版本')
      await this.put(tx, { ...before, version: current.version + 1, updatedAt: Date.now() })
      if (this.localEdition && before.kind === 'entry')
        await updateDetailOffset(tx, before, (await readDetails(tx, [before]))[0])
    })
  }
  async remove(profile: Profile, id: string, expectedVersion?: number) {
    return this.write(async (tx) => {
      const e = await tx.objectStore('entities').get([profile, id])
      if (!e || e.deleted) return null
      if (expectedVersion !== undefined && e.version !== expectedVersion)
        throw new Error('记录已变更，请重新确认删除')
      await this.put(tx, { ...e, deleted: true, updatedAt: Date.now(), version: e.version + 1 })
      return e.version + 1
    })
  }
  async restoreDeleted(profile: Profile, id: string, deletedVersion: number) {
    if (!this.localEdition || profile !== 'guest') throw new Error('此构建不支持恢复已删除记录')
    return this.write(async (tx) => {
      const e = await tx.objectStore('entities').get([profile, id])
      if (!e?.deleted || e.version !== deletedVersion || e.kind === 'goal')
        throw new Error('原记录状态已变更')
      const meta = tx.objectStore('meta'),
        key = recoveryKey(profile, id)
      const prior = (await meta.get(key))?.value as { entityId: string } | undefined
      if (prior) return prior.entityId
      if (e.kind === 'legacy') {
        const day = await tx
          .objectStore('entities')
          .index('profile-kind-date')
          .getAll([profile, 'legacy', e.date])
        if (day.some((row) => !row.deleted)) throw new Error('当日已有旧汇总，请先核对')
      }
      const now = Date.now(),
        entityId = crypto.randomUUID()
      await this.put(tx, { ...e, id: entityId, version: 1, updatedAt: now, deleted: false })
      const details = (await readDetails(tx, [e]))[0]
      if (details) {
        const commandId = crypto.randomUUID()
        await meta.put({
          key: detailKey(profile, entityId),
          value: { ...details, commandId, entityId, recordedAt: now },
        })
        await meta.put({ key: receiptKey(profile, commandId), value: { entityId, createdAt: now } })
      }
      await meta.put({ key, value: { originalId: id, entityId } })
      await this.recalculate(tx, profile, e.date)
      return entityId
    })
  }
  async setGoal(profile: Profile, amountMl: number, first = false) {
    positiveMl(amountMl)
    const date = first ? localDate() : shiftDate(localDate(), 1)
    const id = `goal-${date}`
    await this.write(async (tx) => {
      if (await tx.objectStore('meta').getKey(planKey)) throw new Error('请从我的计划预览并确认修改')
      const before = await tx.objectStore('entities').get([profile, id])
      if (before?.deleted) throw new Error('同日目标已删除，不能复活')
      if (this.localEdition && (first || before)) throw new Error('请从入门设置或我的计划预览并确认修改')
      await this.put(tx, {
        id,
        profile,
        kind: 'goal',
        date,
        amountMl,
        version: (before?.version ?? 0) + 1,
        updatedAt: Date.now(),
        deleted: false,
      })
    })
  }
  async goal(profile: Profile, date = localDate()) {
    const tx = (await this.db).transaction(stores, 'readonly')
    if (this.localEdition) {
      const p = policyOn((await readPlans(tx, profile)).plans, date)
      return p?.mode === 'target' ? p.amountMl : null
    }
    await this.checkEdition(tx)
    const goal = await this.goalIn(tx, profile, date)
    await tx.done
    return goal
  }
  async days(profile: Profile, start: string, end: string) {
    const tx = (await this.db).transaction(stores, 'readonly')
    const rows = await tx
      .objectStore('days')
      .index('profile-date')
      .getAll(IDBKeyRange.bound([profile, start], [profile, end]))
    if (!this.localEdition) {
      await this.checkEdition(tx)
      return rows
    }
    const { plans } = await readPlans(tx, profile)
    return Promise.all(
      rows.map(async (d) => {
        // Unversioned amounts can predate a detail-only import or restore on an earlier build.
        const amounts =
          d.amountsVersion === 1 && d.amounts ? d.amounts : await dayAmounts(tx, profile, d.date)
        const evaluation = evaluate(plans, d.date, amounts)
        return { ...d, amounts, goalMl: evaluation.goalMl, evaluation }
      }),
    )
  }
  async entries(profile: Profile, date: string) {
    const tx = (await this.db).transaction(stores, 'readonly')
    const rows = (await tx.objectStore('entities').index('profile-date').getAll([profile, date])).filter(
      (e) => e.kind !== 'goal' && !e.deleted,
    )
    if (!this.localEdition) return rows
    const details = new Map((await readDetails(tx, rows)).map((d) => [d.entityId, d]))
    return rows.map((e) => ({ ...e, details: details.get(e.id) }))
  }
  async historyPage(profile: Profile, start: string, end: string, after?: HistoryCursor) {
    if (
      !validDate(start) ||
      !validDate(end) ||
      start > end ||
      start.slice(0, 7) !== end.slice(0, 7) ||
      (after && (after.date < start || after.date > end))
    )
      throw new Error('请选择一天或一个月')
    const tx = (await this.db).transaction(['entities', 'meta'], 'readonly')
    const range = IDBKeyRange.bound([profile, after?.date ?? start], [profile, end])
    let cursor = await tx.objectStore('entities').index('profile-date').openCursor(range)
    if (after && cursor && cursor.value.date === after.date) {
      const pk: [string, string] = [profile, after.id]
      if (indexedDB.cmp(cursor.primaryKey, pk) < 0)
        cursor = await cursor.continuePrimaryKey([profile, after.date], pk)
      if (cursor && cursor.value.date === after.date && indexedDB.cmp(cursor.primaryKey, pk) === 0)
        cursor = await cursor.continue()
    }
    const rows: HistoryRow[] = []
    let next: HistoryCursor | undefined
    for (let scanned = 0; cursor && scanned < 200; scanned++) {
      const e = cursor.value
      if (!e.deleted && e.kind !== 'goal') rows.push(e)
      next = { date: e.date, id: e.id }
      cursor = await cursor.continue()
    }
    const result = await Promise.all(
      rows.map(async (row) => {
        if (row.kind !== 'entry') return row
        const details = (await tx.objectStore('meta').get(detailKey(profile, row.id)))?.value as
          EntryDetails | undefined
        return { ...row, details }
      }),
    )
    await tx.done
    return { rows: result, next: cursor ? next : undefined }
  }
  private async checkHistoryOwner(
    tx: IDBPTransaction<WaterDB, typeof stores, 'readonly' | 'readwrite'>,
    command: HistoryCommand,
  ) {
    const current = (await tx.objectStore('meta').get(this.bindingKey))?.value as ProfileBinding | undefined
    if (
      !this.localEdition ||
      command.binding.ownerProfileId !== 'guest' ||
      !current ||
      current.ownerProfileId !== command.binding.ownerProfileId ||
      current.profileGeneration !== command.binding.profileGeneration
    )
      throw new Error('资料已切换，请重新预览')
    if (!/^[a-zA-Z0-9_-]{1,120}$/.test(command.id)) throw new Error('操作标识无效')
  }
  async previewHistory(command: HistoryCommand) {
    const tx = (await this.db).transaction(stores, 'readonly')
    await this.checkHistoryOwner(tx, command)
    return prepareHistory(tx, command)
  }
  async commitHistory(preview: HistoryPreview): Promise<{ edit?: EditReceipt }> {
    return this.write(async (tx) => {
      const { command } = preview,
        profile = command.binding.ownerProfileId
      await this.checkHistoryOwner(tx, command)
      const key = historyReceiptKey(profile, command.id),
        signature = commandSignature(command)
      const prior = (await tx.objectStore('meta').get(key))?.value as
        { signature: string; result: { edit?: EditReceipt } } | undefined
      if (prior) {
        if (prior.signature !== signature) throw new Error('同一操作标识不能更换记录或版本')
        return prior.result
      }
      const plan = await prepareHistory(tx, command)
      if (plan.problems.length) throw new Error(plan.problems.join('\n'))
      if (
        preview.problems.length ||
        JSON.stringify(plan.changes) !== JSON.stringify(preview.changes) ||
        JSON.stringify(plan.days) !== JSON.stringify(preview.days)
      )
        throw new Error('记录或受影响日期已变化，请重新预览')
      const now = Date.now(),
        dates = new Set<string>()
      await writeHistorySnapshot(tx, plan, now)
      for (const { before, after, details } of plan.changes) {
        const updated = { ...before, ...after, updatedAt: now, version: before.version + 1 }
        await this.put(tx, updated, true, dates)
        await updateDetailOffset(tx, updated, details)
      }
      for (const day of dates) await this.recalculate(tx, profile, day)
      const before = plan.changes[0].before
      const result =
        command.action.kind === 'edit' ? { edit: { before, afterVersion: before.version + 1 } } : {}
      await tx.objectStore('meta').put({ key, value: { signature, result } })
      return result
    })
  }
  async historySnapshots(profile: Profile) {
    const prefix = summaryPrefix(profile)
    const rows = await (await this.db).getAll('meta', IDBKeyRange.bound(prefix, prefix + '\uffff'))
    return rows.map((r) => r.value as SnapshotInfo).sort((a, b) => b.createdAt - a.createdAt)
  }
  async cups(profile: Profile) {
    const tx = (await this.db).transaction(stores, 'readonly')
    return readCups(tx, profile)
  }
  async onboarding(binding: ProfileBinding) {
    if (!this.localEdition) throw new Error('入门设置仅供本地游客使用')
    return habitView((await this.db).transaction(stores, 'readonly'), binding)
  }
  async saveOnboarding(view: HabitView, id: string, choice: HabitChoice) {
    if (!this.localEdition) throw new Error('入门设置仅供本地游客使用')
    await this.write(
      (tx) => saveHabit(tx, view, id, choice, (e) => this.put(tx, e)),
      choice.kind === 'goal' || choice.kind === 'enable',
    )
  }
  async saveReminderSettings(
    binding: ProfileBinding,
    expected: ReminderConfig | null,
    next: ReminderConfig,
    command?: import('../core/reminder-control').GuardReceiptInput,
  ) {
    const changed = await this.write(
      async (tx) => {
        if (
          next.enabled &&
          this.localEdition &&
          medicalHold((await readPlans(tx, 'guest')).plans, localDate())
        )
          throw new Error('医嘱计划已暂停普通提醒')
        const meta = tx.objectStore('meta')
        const current = (await meta.get(this.bindingKey))?.value as ProfileBinding | undefined
        if (
          current?.ownerProfileId !== binding.ownerProfileId ||
          current.profileGeneration !== binding.profileGeneration
        )
          throw new Error('资料已切换，请重新打开设置')
        const stored = (await meta.get('reminders'))?.value as ReminderConfig | undefined
        if (command) {
          const identity = (await meta.get('vnext:identity'))?.value ?? 'legacy'
          const scope = [this.bindingKey, identity, binding.ownerProfileId, binding.profileGeneration].join(
            '/',
          )
          if (command.scope !== scope || !/^[a-zA-Z0-9_-]{1,100}$/.test(command.id))
            throw new Error('资料或控制标识已变化')
          const signature = canonical([command, expected, next])
          const receipts = ((await meta.get('guard:receipts'))?.value ?? []) as {
            id: string
            signature: string
          }[]
          const prior = receipts.find((r) => r.id === command.id)
          if (prior) {
            if (prior.signature !== signature) throw new Error('防打扰命令标识重复且内容不同')
            return false
          }
          if (!next.guard || !validGuard(next.guard)) throw new Error('防打扰配置无效')
          await meta.put({
            key: 'guard:receipts',
            value: [...receipts.slice(-31), { id: command.id, signature }],
          })
        }
        if (stored?.rhythm && (!this.localEdition || !equal(stored.rhythm, next.rhythm)))
          throw new Error('请使用新版作息设置')
        if (expected ? !stored || !sameReminder(stored, expected) : stored !== undefined)
          throw new Error('提醒设置已变化，请重新确认')
        await meta.put({
          key: 'reminders',
          value:
            stored?.rhythm && next.enabled !== stored.enabled
              ? { ...next, revision: (stored.revision ?? 0) + 1 }
              : next,
        })
        return true
      },
      true,
      async () => {
        const current = await this.currentBinding(binding.ownerProfileId)
        if (current.profileGeneration !== binding.profileGeneration) throw new Error('资料已变化，请重新确认')
        if (command && (await this.reminderView(binding.ownerProfileId)).facts.scope !== command.scope)
          throw new Error('资料已切换，请重新打开控制中心')
      },
    )
    if (changed && !rhythmDevice && this.localEdition) {
      try {
        const view = await this.reminderView(binding.ownerProfileId)
        if (
          view.binding.profileGeneration === binding.profileGeneration &&
          view.saved &&
          sameReminder(view.saved, next)
        )
          await this.logWebConfig(view, next.revision ?? 0)
      } catch {
        /* Diagnostic I/O is separate from the committed preference. */
      }
    }
  }
  async reminderView(
    profile: Profile,
    now = Date.now(),
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  ) {
    return readReminderView(
      (await this.db).transaction(stores, 'readonly'),
      this.bindingKey,
      profile,
      now,
      zone,
    )
  }
  async saveRhythm(
    view: ReminderView,
    baseline: ReminderConfig,
    rhythm: Rhythm,
    interval: number,
    id: string,
  ) {
    if (!this.localEdition) throw new Error('请使用新版作息设置')
    await this.write((tx) =>
      storeRhythm(
        tx,
        this.bindingKey,
        view,
        baseline,
        rhythm,
        interval,
        id,
        Date.now(),
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      ),
    )
    await this.logWebConfig(view, (baseline.revision ?? 0) + 1)
  }
  async saveCup(profile: Profile, input: CupTemplate) {
    if (!this.localEdition || profile !== 'guest') throw new Error('杯型库仅在本地版可用')
    const cup = validateCup(input)
    await this.write(async (tx) => {
      const current = await readCups(tx, profile)
      const next = current.filter((c) => c.id !== cup.id)
      next.push(cup)
      next.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
      await tx.objectStore('meta').put({ key: cupKey(profile), value: next })
    })
  }
  async exportFile(profile: Profile) {
    if (!this.localEdition) return this.export(profile)
    if (profile !== 'guest') throw new Error('本地备份仅支持当前游客资料')
    const tx = (await this.db).transaction(stores, 'readonly')
    const index = tx.objectStore('entities').index('profile-date')
    if ((await index.count(profileRange(profile))) > backupRows) throw new Error('JSON 超过 20000 条实体')
    const entities = await index.getAll(profileRange(profile))
    const [cups, details, restorations, journal] = await Promise.all([
      readCups(tx, profile),
      readDetails(tx, entities),
      readRecoveries(tx, profile),
      readJournal(tx),
    ])
    const backup = parseLocalBackup(
      JSON.stringify({
        format: 'health-water',
        version: 4,
        schemaVersion: 4,
        scope: 'single-profile',
        profile,
        exportedAt: new Date().toISOString(),
        entities,
        cups,
        details,
        restorations,
      }),
    )
    if (journal.length) {
      const full: PlanBackup = { ...backup, version: 5, schemaVersion: 5, planRevisions: journal }
      return { ...full, sha256: await sha256(canonical(full)) }
    }
    return { ...backup, sha256: await checksum(backup) }
  }
  private async importSource(profile: Profile, raw: string): Promise<Backup | LocalBackup | PlanBackup> {
    checkBackupSize(raw)
    if (this.localEdition && profile !== 'guest') throw new Error('本地版仅支持当前游客资料')
    const header = this.localEdition ? boundedJson(raw) : JSON.parse(raw)
    if (header?.version === 5) {
      if (!this.localEdition) throw new Error('此构建不支持 v5 计划备份，请使用新版游客账本')
      return validatePlanBackup(header)
    }
    if (header?.version !== 4 || !this.localEdition) {
      if (this.localEdition) {
        fields(header, 'format version exportedAt entities')
        if (
          header.exportedAt !== undefined &&
          (typeof header.exportedAt !== 'string' || !Number.isFinite(Date.parse(header.exportedAt)))
        )
          throw new Error('备份日期无效')
        if (Array.isArray(header.entities)) header.entities.forEach(checkEntityFields)
      }
      const backup = parseBackup(raw)
      if (this.localEdition && backup.entities.some((e) => e.profile !== profile))
        throw new Error('请选择属于当前资料的备份')
      return backup
    }
    const backup = validateLocalBackup(header)
    if (backup.profile !== profile) throw new Error('备份与当前资料不符')
    if (header.sha256 !== (await checksum(backup))) throw new Error('备份完整性校验失败')
    return backup
  }
  async prepareBackup(binding: ProfileBinding, raw: string, policy: ImportPolicy): Promise<CheckedImport> {
    if (!this.localEdition || !['keep', 'replace'].includes(policy)) throw new Error('不支持此导入策略')
    const backup = await this.importSource(binding.ownerProfileId, raw)
    const digest = await sha256(raw)
    const tx = (await this.db).transaction(stores, 'readonly')
    await checkBackupOwner(tx, binding)
    const ledgerId = (await tx.objectStore('meta').get('vnext:identity'))?.value ?? null
    if (ledgerId !== null && typeof ledgerId !== 'string') throw new Error('账本标识异常')
    return (await planImport(tx, backup, { id: crypto.randomUUID(), binding, policy, digest, ledgerId }))
      .preview
  }
  commitBackup(checked: CheckedImport, raw: string) {
    return this.applyCheckedBackup(checked, raw)
  }
  private async applyCheckedBackup(checked: CheckedImport, raw: string, restoredIdentity?: string) {
    const { command } = checked
    if (!this.localEdition || !['keep', 'replace'].includes(command.policy))
      throw new Error('不支持此导入策略')
    const backup = await this.importSource(command.binding.ownerProfileId, raw)
    if ((await sha256(raw)) !== command.digest) throw new Error('文件已变化，请重新预览')
    return this.writeBackup(
      async (tx, writes) => {
        const applied = await applyImport(tx, backup, checked, writes)
        if (restoredIdentity && !command.ledgerId)
          await tx.objectStore('meta').put({ key: 'vnext:identity', value: restoredIdentity })
        return applied
      },
      Boolean(checked.hold),
      async (tx) => {
        await checkBackupOwner(tx, command.binding)
        if (await tx.objectStore('meta').get(importReceipt(command.id))) return false
        if (
          ((await tx.objectStore('meta').get('vnext:identity'))?.value ?? null) !== command.ledgerId ||
          !equal((await planImport(tx, backup, command)).preview, checked)
        )
          throw new Error('账本已变化，请重新预览')
        return true
      },
    )
  }
  private writeBackup<T>(
    action: (tx: Tx, writes: BackupWrites) => Promise<{ value: T; finish?: () => Promise<unknown> }>,
    hold: boolean,
    preflight: (tx: Tx) => Promise<boolean>,
  ) {
    return this.policyWrite(hold, preflight, async (tx) => {
      const dates = new Set<string>()
      let firstGoal: string | undefined
      const result = await action(tx, {
        changedDates: dates,
        putEntity: async (e) => {
          if (e.kind === 'goal' && (!firstGoal || e.date < firstGoal)) firstGoal = e.date
          await this.put(tx, e, true, dates)
        },
      })
      if (firstGoal) {
        const days = await tx
          .objectStore('days')
          .index('profile-date')
          .getAll(IDBKeyRange.bound(['guest', firstGoal], ['guest', '\uffff']))
        for (const day of days) dates.add(day.date)
      }
      for (const date of dates) await this.recalculate(tx, 'guest', date)
      await result.finish?.()
      return result.value
    })
  }
  async importPoints(binding: ProfileBinding) {
    if (!this.localEdition) throw new Error('导入恢复点仅供本地版使用')
    const tx = (await this.db).transaction(stores, 'readonly')
    await checkBackupOwner(tx, binding)
    const rows = await tx.objectStore('meta').getAll(IDBKeyRange.bound(pointPrefix, pointPrefix + '\uffff'))
    return rows.map((r) => r.value as ImportPoint).sort((a, b) => b.createdAt - a.createdAt)
  }
  async previewImportRestore(binding: ProfileBinding, id: string) {
    if (!this.localEdition) throw new Error('导入恢复点仅供本地版使用')
    const tx = (await this.db).transaction(stores, 'readonly')
    return previewRestore(tx, binding, id)
  }
  async restoreImport(preview: RestoreImpact) {
    if (!this.localEdition) throw new Error('导入恢复点仅供本地版使用')
    await this.writeBackup(
      (tx, writes) => restorePoint(tx, preview, writes),
      Boolean(preview.hold),
      async (tx) => {
        const current = await previewRestore(tx, preview.binding, preview.point.id)
        if (current.point.restored) return false
        if (!equal(current, preview)) throw new Error('撤回影响已变化，请重新预览')
        return true
      },
    )
  }
  async exportCsv(binding: ProfileBinding, range?: { start: string; end: string }) {
    if (!this.localEdition) throw new Error('CSV 仅供本地版使用')
    const tx = (await this.db).transaction(stores, 'readonly')
    await checkBackupOwner(tx, binding)
    return buildCsv(tx, range)
  }
  async all(profile: Profile) {
    return (await this.db).getAllFromIndex('entities', 'profile-date', profileRange(profile))
  }
  async export(profile: Profile): Promise<Backup> {
    if (profile === 'guest' && (await (await this.db).getKey('meta', planKey)))
      throw new Error('此账本需要完整 v5 导出')
    return {
      format: 'health-water',
      version: 3,
      exportedAt: new Date().toISOString(),
      entities: await this.all(profile),
    }
  }
  async originalBackup() {
    return (await (await this.db).get('backups', 'pre-v3'))?.payload
  }
  async legacyDifferences() {
    return this.setting<string[]>('migration-differences', [])
  }
  async resolveLegacy(date: string, useLocalStorage: boolean) {
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    const raw = (await tx.objectStore('backups').get('pre-v3'))?.payload as LegacySnapshot
    if (useLocalStorage && raw.localStorage) {
      const amount = JSON.parse(raw.localStorage).records?.[date]
      const id = `legacy-local-${date}`
      const previous = await tx.objectStore('entities').get(['guest', id])
      if (amount === 0 && previous && !previous.deleted)
        await this.put(tx, {
          ...previous,
          deleted: true,
          version: previous.version + 1,
          updatedAt: Date.now(),
        })
      else if (typeof amount === 'number' && amount > 0) {
        await this.put(tx, {
          id,
          kind: 'legacy',
          profile: 'guest',
          date,
          originalDate: date,
          amountMl: amount,
          origin: 'v1-local-utc',
          version: (previous?.version ?? 0) + 1,
          updatedAt: Date.now(),
          deleted: previous?.deleted ?? false,
        })
      }
    }
    const differences = ((await tx.objectStore('meta').get('migration-differences'))?.value as string[]) ?? []
    await tx
      .objectStore('meta')
      .put({ key: 'migration-differences', value: differences.filter((d) => d !== date) })
    await tx.done
    this.emit()
  }
  async previewImport(profile: Profile, raw: string) {
    if (this.localEdition) return this.prepareBackup(await this.backupBinding(profile), raw, 'keep')
    const backup = await this.importSource(profile, raw)
    const current = await this.all(profile)
    const byId = new Map(current.map((e) => [e.id, e]))
    const legacy = new Map(current.filter((e) => e.kind === 'legacy' && !e.deleted).map((e) => [e.date, e]))
    let added = 0,
      identical = 0,
      conflicts = 0
    for (const incoming of backup.entities) {
      const e = { ...incoming, profile }
      const existing = byId.get(e.id) ?? (e.kind === 'legacy' && !e.deleted ? legacy.get(e.date) : undefined)
      if (!existing) added++
      else if (sameContent(existing, e)) identical++
      else conflicts++
    }
    return {
      added,
      identical,
      conflicts,
      total: backup.entities.length,
      enriched: 0,
      cupCount: 0,
      cupConflicts: 0,
    }
  }
  async importBackup(profile: Profile, raw: string, conflict: 'keep' | 'replace', freezeLegacyUid?: string) {
    if (freezeLegacyUid && profile !== `user:${freezeLegacyUid}`) throw new Error('旧云迁移必须导入原账号')
    if (this.localEdition) {
      const checked = await this.prepareBackup(await this.backupBinding(profile), raw, conflict)
      await this.commitBackup(checked, raw)
      return
    }
    const backup = await this.importSource(profile, raw)
    await this.write(async (tx) => {
      const existing = await tx.objectStore('entities').index('profile-date').getAll(profileRange(profile))
      await tx.objectStore('backups').put({
        id: `import-${crypto.randomUUID()}`,
        createdAt: Date.now(),
        payload: {
          before: existing,
          beforeCups: [],
          beforeDetails: [],
          beforeRecoveries: [],
          incoming: backup,
        },
      })
      const legacy = new Map(
        existing.filter((e) => e.kind === 'legacy' && !e.deleted).map((e) => [e.date, e]),
      )
      for (const input of backup.entities) {
        const e = validateEntity(input, profile)
        const byId = await tx.objectStore('entities').get([profile, e.id])
        const previous = byId ?? (e.kind === 'legacy' && !e.deleted ? legacy.get(e.date) : undefined)
        // Tombstones are permanent. Restoring a drink requires an explicit new entry.
        if (previous?.deleted && !e.deleted) continue
        if ((previous && conflict === 'keep') || (previous && sameContent(previous, e))) continue
        if (previous && previous.id !== e.id)
          await this.put(tx, {
            ...previous,
            deleted: true,
            updatedAt: Date.now(),
            version: previous.version + 1,
          })
        await this.put(tx, {
          ...e,
          version: (byId?.version ?? 0) + 1,
          updatedAt: Date.now(),
        })
        if (previous?.kind === 'legacy' && legacy.get(previous.date)?.id === previous.id)
          legacy.delete(previous.date)
        if (e.kind === 'legacy' && !e.deleted) legacy.set(e.date, e)
      }
      if (freezeLegacyUid)
        await tx.objectStore('meta').put({ key: `legacyFreezePending:${profile}`, value: true })
    })
  }
  async pending(profile: Profile): Promise<SyncOperation[]> {
    return (await this.db).getAllFromIndex(
      'outbox',
      'profile-order',
      IDBKeyRange.bound([profile, 0], [profile, Number.MAX_SAFE_INTEGER]),
    )
  }
  async conflicts(profile: Profile) {
    return (await this.db).getAllFromIndex('conflicts', 'profile', profile)
  }
  async acknowledge(op: SyncOperation, remote: Entity) {
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    await tx.objectStore('outbox').delete(op.id)
    const remaining = await tx.objectStore('outbox').index('profile-entity').getAll([op.profile, op.entityId])
    if (!remaining.length) await this.put(tx, remote, false)
    await tx.done
    this.emit()
  }
  async receive(profile: Profile, entities: Entity[], cursor: number) {
    const page = entities.map((e) => validateEntity(e))
    if (page.some((e) => e.profile !== profile)) throw new Error('云数据账号不匹配')
    await this.write(async (tx) => {
      for (const e of page) {
        if (await tx.objectStore('outbox').index('profile-entity').count([profile, e.id])) continue
        const current = await tx.objectStore('entities').get([profile, e.id])
        if (current?.deleted && !e.deleted) continue
        await this.put(tx, e, false)
      }
      await tx.objectStore('meta').put({ key: `cursor:${profile}`, value: cursor })
    })
  }
  async markConflict(op: SyncOperation, remote: Entity) {
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    const local = (await tx.objectStore('entities').get([op.profile, op.entityId])) ?? op.entity
    const related = await tx.objectStore('outbox').index('profile-entity').getAll([op.profile, op.entityId])
    for (const item of related) await tx.objectStore('outbox').put({ ...item, status: 'conflict' })
    await tx
      .objectStore('conflicts')
      .put({ id: `${op.profile}|${op.entityId}`, profile: op.profile, local, remote })
    await tx.done
    this.emit()
  }
  async resolveConflict(conflict: Conflict, keepLocal: boolean) {
    const tx = (await this.db).transaction(stores, 'readwrite', { durability: 'strict' })
    const current = await tx.objectStore('conflicts').get(conflict.id)
    if (!current) {
      await tx.done
      return
    }
    const { profile, remote } = current
    const local = (await tx.objectStore('entities').get([profile, current.local.id])) ?? current.local
    const pending = await tx.objectStore('outbox').index('profile-entity').getAll([profile, local.id])
    for (const op of pending) await tx.objectStore('outbox').delete(op.id)
    await this.put(tx, remote, false)
    if (keepLocal && !remote.deleted)
      await this.put(tx, { ...local, version: remote.version + 1, updatedAt: Date.now() })
    await tx.objectStore('conflicts').delete(conflict.id)
    await tx.done
    this.emit()
  }
  async claimGuest(profile: Profile) {
    if (!isAccount(profile)) throw new Error('请先登录')
    await this.importBackup(profile, JSON.stringify(await this.export('guest')), 'keep')
    await this.setSetting(`claimed:${profile}`, true)
  }
  async claimCelebration(profile: Profile, date: string): Promise<boolean> {
    const db = await this.db
    const tx = db.transaction(stores, 'readwrite', { durability: 'strict' })
    const meta = tx.objectStore('meta'),
      key = `celebrated:${profile}:${date}`
    if ((this.localEdition && !(await planDay(tx, profile, date)).reached) || (await meta.get(key))) {
      await tx.done
      return false
    }
    await meta.put({ key, value: true })
    await tx.done
    return true
  }
}
export const repository = new Repository(
  undefined,
  typeof __VNEXT_ENABLED__ !== 'undefined' && __VNEXT_ENABLED__,
)
