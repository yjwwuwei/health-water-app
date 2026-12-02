import type {
  ProfileBinding,
  RecordDrinkCommand,
  CupTemplate,
  EntryDetails,
  LocalBackup,
} from '../core/drink-contract'
import type { Backup, Conflict, DaySummary, DrinkEntry, Entity, Profile, SyncOperation } from '../core/types'
import type { HistoryCommand, HistoryCursor, HistoryPreview, HistoryRow, SnapshotInfo } from '../core/history'
import type {
  CheckedImport,
  ImportPreview,
  CsvFile,
  ImportPoint,
  ImportPolicy,
  RestoreImpact,
} from '../core/backup'

export interface SyncPort {
  setting<T>(key: string, fallback: T): Promise<T>
  pending(profile: Profile): Promise<SyncOperation[]>
  receive(profile: Profile, page: Entity[], cursor: number): Promise<void>
  markConflict(operation: SyncOperation, remote: Entity): Promise<void>
  acknowledge(operation: SyncOperation, remote: Entity): Promise<void>
}
export type { ImportPreview } from '../core/backup'
export interface EditReceipt {
  before: Entity
  afterVersion: number
}
import type { HabitChoice, HabitView } from '../core/onboarding'
import type { GoalEvaluation, PlanCommand, PlanPreview, PlanRevision, TimelineItem } from '../core/plans'
import type { PlanBackup } from '../core/plan-backup'
import type { ReminderConfig } from '../core/types'

export interface RepositoryPort extends SyncPort {
  reminderView(
    profile: Profile,
    now?: number,
    zone?: string,
  ): Promise<import('../data/reminder-rhythm').ReminderView>
  saveRhythm(
    view: import('../data/reminder-rhythm').ReminderView,
    baseline: ReminderConfig,
    rhythm: import('../core/reminder-rhythm').Rhythm,
    interval: number,
    id: string,
  ): Promise<void>
  plans(profile: Profile): Promise<{ plans: TimelineItem[]; journal: PlanRevision[] }>
  evaluateDay(profile: Profile, date: string): Promise<GoalEvaluation>
  previewPlan(command: PlanCommand): Promise<PlanPreview>
  commitPlan(preview: PlanPreview): Promise<void>
  medicalHold(): Promise<boolean>
  onboarding(binding: ProfileBinding): Promise<HabitView>
  saveOnboarding(view: HabitView, id: string, choice: HabitChoice): Promise<void>
  saveReminderSettings(
    binding: ProfileBinding,
    expected: ReminderConfig | null,
    next: ReminderConfig,
    command?: import('../core/reminder-control').GuardReceiptInput,
  ): Promise<void>
  initialize(snapshot?: undefined, boot?: import('../core/startup').BootAttempt): Promise<void>
  subscribe(listener: () => void): () => void
  drainWrites(): Promise<void>
  currentBinding(profile: Profile): Promise<ProfileBinding>
  bindProfile(profile: Profile, boot?: import('../core/startup').BootAttempt): Promise<ProfileBinding>
  record(command: RecordDrinkCommand): Promise<string>
  add(
    profile: Profile,
    amount: number,
    time?: number,
    source?: DrinkEntry['source'],
    id?: string,
  ): Promise<string>
  edit(
    profile: Profile,
    id: string,
    amount: number,
    time?: number,
    zone?: string,
    expectedVersion?: number,
  ): Promise<EditReceipt>
  undoEdit(profile: Profile, receipt: EditReceipt): Promise<void>
  remove(profile: Profile, id: string, expectedVersion?: number): Promise<number | null>
  restoreDeleted(profile: Profile, id: string, deletedVersion: number): Promise<string>
  goal(profile: Profile, date?: string): Promise<number | null>
  setGoal(profile: Profile, amount: number, first?: boolean): Promise<void>
  days(profile: Profile, start: string, end: string): Promise<DaySummary[]>
  entries(profile: Profile, date: string): Promise<(Entity & { details?: EntryDetails })[]>
  historyPage(
    profile: Profile,
    start: string,
    end: string,
    after?: HistoryCursor,
  ): Promise<{ rows: HistoryRow[]; next?: HistoryCursor }>
  previewHistory(command: HistoryCommand): Promise<HistoryPreview>
  commitHistory(preview: HistoryPreview): Promise<{ edit?: EditReceipt }>
  historySnapshots(profile: Profile): Promise<SnapshotInfo[]>
  cups(profile: Profile): Promise<CupTemplate[]>
  saveCup(profile: Profile, cup: CupTemplate): Promise<void>
  webJournal(
    profile: Profile,
    request: import('../core/reminder-journal').JournalRequest,
  ): Promise<import('../core/reminder-journal').JournalView>
  exportFile(profile: Profile): Promise<Backup | ((LocalBackup | PlanBackup) & { sha256: string })>
  prepareBackup(binding: ProfileBinding, raw: string, policy: ImportPolicy): Promise<CheckedImport>
  commitBackup(preview: CheckedImport, raw: string): Promise<string | null>
  importPoints(binding: ProfileBinding): Promise<ImportPoint[]>
  previewImportRestore(binding: ProfileBinding, id: string): Promise<RestoreImpact>
  restoreImport(preview: RestoreImpact): Promise<void>
  exportCsv(binding: ProfileBinding, range?: { start: string; end: string }): Promise<CsvFile>
  setSetting(key: string, value: unknown): Promise<void>
  export(profile: Profile): Promise<Backup>
  previewRecoveryFile(raw: string): Promise<CheckedImport>
  recoverLocalBackup(raw: string, preview?: CheckedImport): Promise<void>
  originalBackup(): Promise<unknown>
  legacyDifferences(): Promise<string[]>
  resolveLegacy(date: string, useLocalStorage: boolean): Promise<void>
  previewImport(profile: Profile, raw: string): Promise<ImportPreview>
  importBackup(
    profile: Profile,
    raw: string,
    conflict: 'keep' | 'replace',
    freezeLegacyUid?: string,
  ): Promise<void>
  conflicts(profile: Profile): Promise<Conflict[]>
  resolveConflict(conflict: Conflict, keepLocal: boolean): Promise<void>
  claimGuest(profile: Profile): Promise<void>
  claimCelebration(profile: Profile, date: string): Promise<boolean>
}
