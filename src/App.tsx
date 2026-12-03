import { PlanCenter } from './features/goals/PlanCenter'
import { medicalHold, type GoalEvaluation, type TimelineItem, type PlanRevision } from './core/plans'
import { withPendingWrite } from './platform/update-activity'
import { OfflineStatus } from './features/backup/OfflineStatus'
import { StartupScreen } from './features/backup/StartupScreen'
import { useLedgerStartup } from './app/useLedgerStartup'
import { BackupCenter } from './features/backup/BackupCenter'
import type { EditReceipt } from './application/repository-port'
import { CupManager } from './features/cups/CupManager'
import { LocalToday } from './features/today/LocalToday'
import { Onboarding } from './features/onboarding/Onboarding'
import { useOnline } from './app/useOnline'
import { resolveWallTime, wallTimeChoices, offsetLabel } from './core/wall-time'
import {
  parseMl,
  beverageNames,
  type KnownBeverage,
  type RecordDrinkCommand,
  type EntryDetails,
} from './core/drink-contract'
import { Drop } from './ui/Drop'
import { errorMessage } from './core/error'
import { Navigation, type Tab } from './app/Navigation'
import { useAccount } from './app/useAccount'
import { History } from './features/history/History'
import { ChangePreview } from './features/history/HistoryChanges'
import type { HistoryPreview } from './core/history'
import { inputTime, type Editor } from './features/record/editor'
import { useRecording } from './features/record/useRecording'
import { ControlCenter } from './features/reminders/ControlCenter'
import { RhythmEditor } from './features/reminders/RhythmEditor'
import { useReminders } from './features/reminders/useReminders'
import { useBackupImport, type ImportTarget } from './features/backup/useBackupImport'
import type { ProfileBinding, CupTemplate } from './core/drink-contract'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { localDate, monthRange, shiftDate } from './core/dates'
import {
  DEFAULT_REMINDER,
  type Conflict,
  type DaySummary,
  type Entity,
  type Profile,
  type ReminderConfig,
} from './core/types'
import { ledger as repo } from './app/services'
import { capabilities } from './app/capabilities'
import { readBackupFile, saveJson } from './platform/files'
import { Modal } from './ui/Modal'
import { useSync } from './ui/useSync'
import './styles.css'
import './ui/vnext.css'
const PoseCheckin = lazy(() => import('./ui/PoseCheckin'))
const CloudPanel = lazy(() => import('./ui/CloudPanel'))
const Leaderboard = lazy(() => import('./ui/Leaderboard'))
export default function App() {
  const settingsFocus = useRef<'backup-import' | 'goal-settings' | undefined>(undefined)
  const [profile, setProfile] = useState<Profile>('guest'),
    [tab, setTab] = useState<Tab>('today'),
    [now, setNow] = useState(Date.now)
  const today = localDate(now)
  const online = useOnline()
  const [todayRows, setTodayRows] = useState<(Entity & { details?: EntryDetails })[]>([])
  const [optionalState, setOptionalState] = useState('pending')
  const [loadedDay, setLoadedDay] = useState('')
  const [editorError, setEditorError] = useState('')
  const [editPreview, setEditPreview] = useState<HistoryPreview>()
  const editorRetry = useRef<{ draft: Editor; command: RecordDrinkCommand } | undefined>(undefined)
  const [selectedDate, setSelectedDate] = useState(localDate()),
    [month, setMonth] = useState(localDate().slice(0, 7))
  const [days, setDays] = useState<DaySummary[]>([]),
    [entries, setEntries] = useState<Entity[]>([]),
    [total, setTotal] = useState(0),
    [goal, setGoal] = useState<number | null>(null)
  const [goalInput, setGoalInput] = useState(__VNEXT_ENABLED__ ? '' : '2000'),
    [nextGoal, setNextGoal] = useState<number | null>(null)
  const [goalEdited, setGoalEdited] = useState(false)
  const [draftNickname, setDraftNickname] = useState<string>()
  const [message, setMessage] = useState(''),
    [editor, setEditor] = useState<Editor>(),
    [saving, setSaving] = useState(false)
  const [planState, setPlanState] = useState<{ plans: TimelineItem[]; journal: PlanRevision[] }>({
    plans: [],
    journal: [],
  })
  const [currentEvaluation, setCurrentEvaluation] = useState<GoalEvaluation>()
  const [selectedEvaluation, setSelectedEvaluation] = useState<GoalEvaluation>()
  const [poseEnabled, setPoseEnabled] = useState(false),
    [poseOpen, setPoseOpen] = useState(false)
  const [storedReminders, setReminders] = useState<ReminderConfig>(DEFAULT_REMINDER)
  const controlTrigger = useRef<HTMLButtonElement>(null)
  const [controlOpen, setControlOpen] = useState(false)
  const [resumeRevision, setResumeRevision] = useState(0)
  const [cloudDialog, setCloudDialog] = useState<{ kind: 'login' | 'legacy'; target: ImportTarget }>(),
    [boardOpen, setBoardOpen] = useState(false)
  const [board, setBoard] = useState({ enabled: false, nickname: '' }),
    [boardSaving, setBoardSaving] = useState(false)
  const [conflicts, setConflicts] = useState<Conflict[]>([]),
    [differences, setDifferences] = useState<string[]>([])
  const [recovery, setRecovery] = useState<
    { kind: 'edit'; receipt: EditReceipt } | { kind: 'delete'; id: string; version: number }
  >()
  const [deleteTarget, setDeleteTarget] = useState<Entity>(),
    [claimOpen, setClaimOpen] = useState(false)
  const [cups, setCups] = useState<CupTemplate[]>([]),
    [cupsOpen, setCupsOpen] = useState(false)
  const activeProfile = useRef(profile)
  const scope = useRef(0)
  const { importData, setImportData, preview, applyImport, importAccountLegacy } = useBackupImport(
    profile,
    scope,
    current,
    () => setCloudDialog(undefined),
  )
  const binding = useRef<Promise<ProfileBinding> | null>(null)
  const { undo, setUndo, add, makeCommand, commitDrink, unconfirmed, submit, setUnconfirmed } = useRecording(
    profile,
    today,
    currentEvaluation?.eligibleMl ?? total,
    binding,
    scope,
    setMessage,
  )
  const request = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const fileTarget = useRef<ImportTarget | null>(null)
  const features = capabilities(poseEnabled)
  const switchProfile = useCallback(
    (next: Profile) => {
      if (activeProfile.current === next) return
      activeProfile.current = next
      scope.current++
      const nextBinding = repo.bindProfile(next)
      binding.current = nextBinding
      void nextBinding.catch((e) => {
        if (binding.current === nextBinding) setMessage(errorMessage(e))
      })
      request.current++
      fileTarget.current = null
      setProfile(next)
      setDays([])
      setEntries([])
      setTotal(0)
      setGoal(null)
      setNextGoal(null)
      setGoalEdited(false)
      setDraftNickname(undefined)
      setGoalInput(__VNEXT_ENABLED__ ? '' : '2000')
      setUndo(undefined)
      setUnconfirmed([])
      setRecovery(undefined)
      setEditor(undefined)
      setEditPreview(undefined)
      setSaving(false)
      setImportData(undefined)
      setDeleteTarget(undefined)
      setClaimOpen(false)
      setPoseOpen(false)
      setBoardOpen(false)
      setCloudDialog(undefined)
      setConflicts([])
      setBoard({ enabled: false, nickname: '' })
      setBoardSaving(false)
      setMessage('')
    },
    [setImportData, setUndo, setUnconfirmed],
  )
  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const serial = ++request.current
      const p = profile
      const [start, end] = monthRange(`${month}-01`)
      const [range, list, futureGoal, templates, policies, currentEval, selectedEval] = await Promise.all([
        repo.days(p, start, end),
        repo.entries(p, __VNEXT_ENABLED__ ? today : selectedDate),
        repo.goal(p, shiftDate(today, 1)),
        __VNEXT_ENABLED__ ? repo.cups(p) : [],
        __VNEXT_ENABLED__ ? repo.plans(p) : undefined,
        repo.evaluateDay(p, today),
        __VNEXT_ENABLED__ && selectedDate !== today ? repo.evaluateDay(p, selectedDate) : undefined,
      ])
      signal?.throwIfAborted()
      if (serial !== request.current || p !== activeProfile.current) return
      setLoadedDay(p + today)
      setTodayRows(list)
      setCups(templates)
      if (policies) setPlanState(policies)
      setCurrentEvaluation(currentEval)
      setSelectedEvaluation(selectedDate === today ? currentEval : selectedEval)
      setDays(range)
      if (!__VNEXT_ENABLED__) setEntries(list)
      setTotal(currentEval.totalRecordedMl)
      setGoal(currentEval.goalMl)
      setNextGoal(futureGoal)
      const current = () => !signal?.aborted && serial === request.current && p === activeProfile.current
      void Promise.all([
        repo.setting('reminders', DEFAULT_REMINDER).then((value) => {
          if (current()) setReminders(value)
        }),
        repo.setting('poseEnabled', false).then((value) => {
          if (current()) setPoseEnabled(value)
        }),
        repo.setting(`board:${p}`, { enabled: false, nickname: '' }).then((value) => {
          if (current()) setBoard(value)
        }),
        repo.conflicts(p).then((value) => {
          if (current()) setConflicts(value)
        }),
        p === 'guest' &&
          repo.legacyDifferences().then((value) => {
            if (current()) setDifferences(value)
          }),
      ])
        .then(() => {
          if (current()) setOptionalState('ready')
        })
        .catch(() => {
          if (current()) {
            setOptionalState('degraded')
            setMessage('部分设置暂时无法读取，账本仍可使用。')
          }
        })
    },
    [profile, month, selectedDate, today],
  )
  const boot = useLedgerStartup(async (attempt) => {
    const owner = activeProfile.current
    await repo.initialize(undefined, attempt)
    attempt.signal.throwIfAborted()
    const session = await repo.bindProfile(owner, attempt)
    attempt.phase('firstRead')
    await reload(attempt.signal)
    const current = await repo.currentBinding(owner)
    attempt.signal.throwIfAborted()
    if (activeProfile.current !== owner || current.profileGeneration !== session.profileGeneration)
      throw new Error('资料已变化，请重新读取')
    binding.current = Promise.resolve(session)
  })
  const ready = boot.state === 'ready'
  const sync = useSync(profile, features.cloud && ready)
  useEffect(() => {
    if (!ready) return
    const refresh = () => {
      const epoch = scope.current
      void reload().catch((e) => {
        if (scope.current === epoch) setMessage(errorMessage(e))
      })
    }
    refresh()
    return repo.subscribe(refresh)
  }, [ready, reload])
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const resume = () => {
      if (document.visibilityState === 'visible') {
        tick()
        setResumeRevision((n) => n + 1)
      }
    }
    const timer = setInterval(tick, 15000)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])
  useAccount(ready, switchProfile, setMessage)
  const {
    reminderMessage,
    updateReminders,
    nativeOnly,
    displayReminders: reminders,
  } = useReminders(
    ready && loadedDay === profile + today,
    storedReminders,
    profile,
    currentEvaluation?.reached ?? false,
    today,
    resumeRevision,
  )
  useEffect(() => {
    if (tab === 'settings' && settingsFocus.current) {
      document.getElementById(settingsFocus.current)?.focus()
      settingsFocus.current = undefined
    }
  }, [tab])
  function showSetting(id: 'backup-import' | 'goal-settings') {
    if (tab === 'settings') requestAnimationFrame(() => document.getElementById(id)?.focus())
    else {
      settingsFocus.current = id
      setTab('settings')
    }
  }
  function habits(location: 'today' | 'settings') {
    return (
      <Onboarding
        location={location}
        native={features.reminders}
        nativeOnly={nativeOnly}
        backup={() => showSetting('backup-import')}
        goalSettings={() => showSetting('goal-settings')}
        enable={(view, id, active) =>
          updateReminders({ ...view.reminders, enabled: true }, { view, id, active })
        }
      />
    )
  }
  async function perform(action: (isCurrent: () => boolean) => Promise<unknown>, success?: string) {
    const epoch = scope.current
    const isCurrent = () => epoch === scope.current
    try {
      await withPendingWrite(() => action(isCurrent))
      if (isCurrent() && success) setMessage(success)
    } catch (e) {
      if (isCurrent()) setMessage(errorMessage(e))
    }
  }
  function exportJson(name: string, value: () => Promise<unknown>) {
    return perform(async (current) => {
      const file = await value()
      if (!current()) return
      const result = await saveJson(name, file)
      if (current()) setMessage(result)
    })
  }
  function openEditor(draft: Editor) {
    setNow(Date.now())
    editorRetry.current = undefined
    setEditPreview(undefined)
    setEditorError('')
    setEditor(draft)
  }
  function showHistory() {
    setSelectedDate(today)
    setMonth(today.slice(0, 7))
    setTab('history')
  }
  function current(target: ImportTarget) {
    return target.profile === activeProfile.current && target.epoch === scope.current
  }
  function openCloud(kind: 'login' | 'legacy') {
    setCloudDialog({ kind, target: { profile, epoch: scope.current } })
  }
  const editorZone = editor?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  let validZone = true
  if (editor) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: editorZone })
    } catch {
      validZone = false
    }
  }
  const changedTime =
    editor &&
    (editor.time !== editor.originalTime ||
      (editor.entity?.kind === 'entry' && editorZone !== editor.entity.timeZone))
  const needsPreview =
    features.localEdition &&
    editor?.entity?.kind === 'entry' &&
    (editor.entity.date !== editor.time.slice(0, 10) || editorZone !== editor.entity.timeZone)
  const editorChoices = editor && changedTime && validZone ? wallTimeChoices(editor.time, editorZone) : []
  async function saveEditor(e: React.FormEvent) {
    e.preventDefault()
    if (!editor || saving) return
    setEditorError('')
    setSaving(true)
    const epoch = scope.current
    try {
      if (!validZone) throw new Error('请输入有效的 IANA 时区')
      const amount = parseMl(editor.amount)
      const occurredAt =
        editor.entity?.kind === 'legacy' || !changedTime
          ? undefined
          : resolveWallTime(editor.time, editorZone, editor.offsetChoice) +
            (needsPreview &&
            editor.entity?.kind === 'entry' &&
            editor.time.slice(11) === editor.originalTime?.slice(11)
              ? editor.entity.occurredAt % 60000
              : 0)
      if (editor.entity) {
        if (needsPreview && !editPreview && editor.entity.kind === 'entry') {
          const plan = await repo.previewHistory({
            id: crypto.randomUUID(),
            binding: await repo.currentBinding(profile),
            action: {
              kind: 'edit',
              target: { id: editor.entity.id, version: editor.entity.version },
              amountMl: amount,
              occurredAt: occurredAt ?? editor.entity.occurredAt,
              timeZone: editorZone,
            },
          })
          if (epoch === scope.current) setEditPreview(plan)
          return
        }
        const receipt = editPreview
          ? (await repo.commitHistory(editPreview)).edit!
          : await repo.edit(profile, editor.entity.id, amount, occurredAt, editorZone, editor.entity.version)
        if (epoch === scope.current && features.localEdition) {
          setUndo(undefined)
          setRecovery({ kind: 'edit', receipt })
          setMessage('已保存修改')
        }
      } else {
        if (editorRetry.current?.draft !== editor) {
          const command = await makeCommand(amount, {
            occurredAt,
            timeZone: editorZone,
            source: editor.source,
            beverage: editor.beverage,
          })
          editorRetry.current = { draft: editor, command }
        }
        await commitDrink(editorRetry.current.command)
        if (epoch === scope.current) setRecovery(undefined)
      }
      if (epoch === scope.current) {
        setEditor(undefined)
        setEditPreview(undefined)
      }
    } catch (error) {
      if (epoch === scope.current) setEditorError(errorMessage(error))
    } finally {
      if (epoch === scope.current) setSaving(false)
    }
  }
  async function changeBoard(enabled: boolean) {
    const target = { profile, epoch: scope.current }
    setBoardSaving(true)
    try {
      const cloud = await import('./cloud/firebase')
      if (!current(target)) return
      if (enabled && (await repo.pending(profile)).length)
        throw new Error('请先完成记录同步和冲突处理，再加入榜单')
      if (!current(target)) return
      await cloud.publishSummary(repo, profile.slice(5), draftNickname ?? board.nickname, enabled, true)
      await repo.setSetting(`board:${profile}`, {
        ...board,
        nickname: draftNickname ?? board.nickname,
        enabled,
      })
      if (current(target)) setDraftNickname(undefined)
      if (current(target)) setMessage(enabled ? '已加入榜单' : '已退出榜单，公开摘要已删除')
    } catch (e) {
      if (current(target)) setMessage(errorMessage(e))
    } finally {
      if (current(target)) setBoardSaving(false)
    }
  }
  if (!ready) return <StartupScreen boot={boot} key={boot.attempt} />
  const notice = (message || (features.localEdition && (undo || recovery))) && (
    <div className="notice" role="status">
      <span>{message}</span>
      {features.localEdition && undo && (
        <button
          className="undo"
          onClick={() => {
            const id = undo
            void perform(async (active) => {
              await repo.remove(profile, id)
              if (active()) setUndo((previous) => (previous === id ? undefined : previous))
            }, '已撤销刚才的记录')
          }}
        >
          撤销刚才那一笔
        </button>
      )}
      {features.localEdition && recovery && (
        <button
          className="undo"
          onClick={() =>
            void perform(
              async (active) => {
                if (recovery.kind === 'edit') await repo.undoEdit(profile, recovery.receipt)
                else await repo.restoreDeleted(profile, recovery.id, recovery.version)
                if (active()) setRecovery((previous) => (previous === recovery ? undefined : previous))
              },
              recovery.kind === 'edit' ? '已恢复修改前的内容' : '已另建记录，原删除标记仍保留',
            )
          }
        >
          {recovery.kind === 'edit' ? '撤销本次编辑' : '恢复为新记录'}
        </button>
      )}
      <button
        onClick={() => {
          setMessage('')
          if (features.localEdition) {
            setUndo(undefined)
            setRecovery(undefined)
          }
        }}
        aria-label="关闭提示"
      >
        ×
      </button>
    </div>
  )
  const percent = goal ? Math.min((total / goal) * 100, 100) : 0
  return (
    <div
      className={features.localEdition ? 'app-shell vnext' : 'app-shell'}
      data-update-busy={saving || boardSaving}
      data-update-draft={unconfirmed.length > 0 || goalEdited || draftNickname !== undefined}
      data-optional={optionalState}
      data-boot-stage="ready"
      data-boot-generation={boot.attempt}
      data-boot-trace={JSON.stringify(boot.trace)}
    >
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">
            <Drop small />
          </span>
          <div>
            {!features.localEdition && <span className="eyebrow">A LITTLE, OFTEN</span>}
            <strong>{features.localEdition ? '水滴生活' : '健康喝水'}</strong>
          </div>
        </div>
        <span className="local-badge">
          {profile === 'guest' ? (!online ? '离线 · 本地记录' : '本地记录') : '我的云账户'}
        </span>
      </header>
      <main>
        <div className="page-heading">
          <div>
            <p className="eyebrow">
              {new Date(`${today}T12:00:00`).toLocaleDateString('zh-CN', {
                month: 'long',
                day: 'numeric',
                weekday: 'long',
              })}
            </p>
            <h1>
              {tab === 'today'
                ? features.localEdition
                  ? '今天'
                  : '给自己一点水分。'
                : tab === 'history'
                  ? features.localEdition
                    ? '记录历史'
                    : '每一小步，都算数。'
                  : features.localEdition
                    ? '我的设置'
                    : '找到舒服的节奏。'}
            </h1>
          </div>
          {!features.localEdition && <span className="edition">v{__CLOUD_ENABLED__ ? '3.1' : '3.0'}</span>}
        </div>
        {unconfirmed.map((cmd) => (
          <div className="notice write-failure" key={cmd.commandId}>
            <span role="alert">{cmd.amountMl} mL 保存未确认，草稿仅在本次会话保留。</span>
            <button onClick={() => void perform(() => submit(cmd))}>重试这笔记录</button>
          </div>
        ))}
        {tab === 'settings' && <OfflineStatus online={online} />}
        {(!features.localEdition || tab !== 'today') && notice}
        {differences.length > 0 && (
          <section className="card warning">
            <h2>旧数据有 {differences.length} 个日期需要核对</h2>
            <p>目前采用旧数据库中的汇总，另一份 localStorage 原文仍在备份中。</p>
            {differences.map((date) => (
              <div className="row" key={date}>
                <span>{date}</span>
                <button onClick={() => void perform(() => repo.resolveLegacy(date, false))}>保留当前</button>
                <button onClick={() => void perform(() => repo.resolveLegacy(date, true))}>采用另一份</button>
              </div>
            ))}
          </section>
        )}
        {tab === 'today' && features.localEdition && (
          <LocalToday
            habits={habits('today')}
            notice={notice}
            loaded={loadedDay === profile + today}
            total={total}
            goal={goal}
            evaluation={currentEvaluation}
            next={planState.plans.find((p) => p.date > today)}
            rows={todayRows}
            cups={cups}
            makeCommand={(cup, amount) => makeCommand(amount, { cup })}
            commit={async (command) => {
              await submit(command)
              setRecovery(undefined)
            }}
            manage={() => setCupsOpen(true)}
            custom={() => openEditor({ amount: '', time: inputTime(), source: 'manual' })}
            history={showHistory}
            settings={() => setTab('settings')}
            control={() => {
              setTab('settings')
              setControlOpen(true)
            }}
            reminder={
              features.reminders
                ? reminderMessage || '正在读取系统提醒状态…'
                : '后台提醒可在 Android 安装版开启。'
            }
            pose={features.pose ? () => setPoseOpen(true) : undefined}
          />
        )}
        {tab === 'today' && !features.localEdition && (
          <>
            <section className="hero card">
              <div className="hero-copy">
                <p className="eyebrow">TODAY’S WATER</p>
                <h2>今天，慢慢来</h2>
                <p className="muted">少量多次，照顾自己的日常。</p>
                <div className="water-total">
                  <strong>{total.toLocaleString()}</strong>
                  <span>ml</span>
                </div>
                <p>
                  {goal ? (
                    <>
                      今日目标 <strong>{goal.toLocaleString()} ml</strong>
                    </>
                  ) : (
                    '在设置中选择适合自己的目标'
                  )}
                </p>
                <p className="progress-copy">
                  {goal && total >= goal
                    ? '今天的目标已完成 ✓'
                    : goal
                      ? `距离目标还有 ${Math.max(0, goal - total)} ml`
                      : '记录从现在开始'}
                </p>
              </div>
              <div className="water-visual" role="img" aria-label={`今日饮水进度 ${Math.round(percent)}%`}>
                <div className="water-fill" style={{ height: `${Math.max(7, percent)}%` }} />
                <div className="water-percent">
                  <Drop />
                  <strong>
                    {Math.round(percent)}
                    <small>%</small>
                  </strong>
                </div>
                <span className="glass-line" />
              </div>
            </section>
            <section className="card">
              <div className="section-heading">
                <h2>刚刚喝了多少？</h2>
                <span className="caption">轻点一下，记下来</span>
              </div>
              <div className="quick-grid">
                {[100, 250, 500].map((amount, i) => (
                  <button className="quick-add" key={amount} onClick={() => void perform(() => add(amount))}>
                    <svg aria-hidden="true" width="32" height="36" viewBox="0 0 32 36">
                      <path
                        d={`M${7 - i} 5h${18 + i * 2}l-3 25H${10 - i}Z`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                      <path d="M9 17h14l-1.5 11h-11Z" fill="currentColor" opacity=".25" />
                    </svg>
                    <strong>
                      + {amount}
                      <small> ml</small>
                    </strong>
                    <span>{['小口补水', '一杯刚好', '满满一瓶'][i]}</span>
                  </button>
                ))}
              </div>
              <button
                className="custom-add"
                onClick={() => openEditor({ amount: '', time: inputTime(), source: 'manual' })}
              >
                ＋ 自定义记录
              </button>
            </section>
            {undo && (
              <button
                className="text-button"
                onClick={() =>
                  void perform(async (isCurrent) => {
                    await repo.remove(profile, undo)
                    if (isCurrent()) setUndo(undefined)
                  }, '已撤销刚才的记录')
                }
              >
                撤销刚才那一笔
              </button>
            )}

            <div className="two-columns">
              <section className="card mini-card">
                <span className="small-icon">◷</span>
                <h2>规律一点，轻松一点</h2>
                <p>
                  {reminders.enabled
                    ? `${reminders.start}–${reminders.end} · 每 ${reminders.intervalMinutes} 分钟`
                    : '让温和的提醒，陪你养成习惯。'}
                </p>
                <button className="text-button" onClick={() => setTab('settings')}>
                  {reminders.enabled ? '调整提醒 →' : '设置提醒 →'}
                </button>
              </section>
              <section className="card mini-card">
                <span className="small-icon">↗</span>
                <h2>看看自己的足迹</h2>
                <p>查看每一笔记录，也可以补记和修改。</p>
                <button
                  className="text-button"
                  onClick={() => {
                    setSelectedDate(today)
                    setMonth(today.slice(0, 7))
                    setTab('history')
                  }}
                >
                  打开历史 →
                </button>
              </section>
            </div>
            {features.pose && (
              <button className="card feature-link" onClick={() => setPoseOpen(true)}>
                <span>✧ 趣味姿势打卡</span>
                <span>试一试 →</span>
              </button>
            )}
          </>
        )}
        {tab === 'history' && (
          <History
            evaluation={__VNEXT_ENABLED__ ? selectedEvaluation : undefined}
            key={profile}
            profile={profile}
            {...{
              month,
              today,
              selectedDate,
              days,
              entries,
              setMonth,
              setSelectedDate,
              setEditor: openEditor,
              setDeleteTarget,
            }}
          />
        )}
        {tab === 'settings' && (
          <>
            {features.localEdition && (
              <section className="card">
                <h2>提醒控制中心</h2>
                <button ref={controlTrigger} onClick={() => setControlOpen(true)}>
                  查看提醒状态与暂停
                </button>
                {controlOpen && (
                  <ControlCenter
                    key={profile}
                    profile={profile}
                    native={features.reminders}
                    returnFocus={controlTrigger}
                    close={() => setControlOpen(false)}
                  />
                )}
              </section>
            )}
            {features.localEdition ? (
              <PlanCenter today={today} evaluation={currentEvaluation} {...planState} />
            ) : (
              <section className="card">
                <p className="eyebrow">YOUR RHYTHM</p>
                <h2 id="goal-settings" tabIndex={-1}>
                  每天的饮水目标
                </h2>
                <p className="muted">这是个人记录目标，可以按自己的情况调整。</p>
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void perform(
                      async (active) => {
                        await repo.setGoal(
                          profile,
                          parseMl(goalInput),
                          goal === null && !features.localEdition,
                        )
                        if (active()) setGoalEdited(false)
                      },
                      goal === null && !features.localEdition ? '已设置目标' : '新目标将于明天生效',
                    )
                  }}
                >
                  <label>
                    目标（ml）
                    <input
                      type="number"
                      min="1"
                      max="100000"
                      step="1"
                      required
                      value={goalInput}
                      onChange={(e) => {
                        setGoalEdited(true)
                        setGoalInput(e.target.value)
                      }}
                    />
                  </label>
                  <button className="primary">保存目标</button>
                </form>
                <p className="caption">
                  今天 {goal === null ? '未设置' : goal + ' mL'}
                  {nextGoal !== goal && nextGoal !== null
                    ? ` · 明天起 ${nextGoal} ml`
                    : ' · 修改从次日生效，历史保持原目标'}
                  {features.localEdition && ' · 新设置生效日期 ' + shiftDate(today, 1)}
                </p>
              </section>
            )}
            <section className="card">
              <div className="section-heading">
                <h2>温和的提醒</h2>
                <label className="switch">
                  <input
                    type="checkbox"
                    aria-label="开启饮水提醒"
                    disabled={!features.reminders || medicalHold(planState.plans, today)}
                    checked={reminders.enabled}
                    onChange={(e) =>
                      void perform(() => updateReminders({ ...reminders, enabled: e.target.checked }))
                    }
                  />
                  <span />
                </label>
              </div>
              <p className="muted">
                {medicalHold(planState.plans, today)
                  ? '医嘱计划已暂停普通提醒，退出后需手动开启。'
                  : features.reminders
                    ? '达标后今天不再提醒，明天自动恢复。系统节电可能使通知延迟。'
                    : '后台提醒在 Android 安装版中提供。网页版可以继续记录和查看历史。'}
              </p>
              {features.localEdition ? (
                <RhythmEditor
                  key={profile}
                  profile={profile}
                  config={reminders}
                  native={features.reminders}
                />
              ) : (
                <div className="reminder-fields">
                  <label>
                    开始时间
                    <input
                      type="time"
                      disabled={!features.reminders}
                      value={reminders.start}
                      onChange={(e) =>
                        void perform(() => updateReminders({ ...reminders, start: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    结束时间
                    <input
                      type="time"
                      disabled={!features.reminders}
                      value={reminders.end}
                      onChange={(e) =>
                        void perform(() => updateReminders({ ...reminders, end: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    提醒间隔
                    <select
                      disabled={!features.reminders}
                      value={reminders.intervalMinutes}
                      onChange={(e) =>
                        void perform(() =>
                          updateReminders({ ...reminders, intervalMinutes: Number(e.target.value) }),
                        )
                      }
                    >
                      {[30, 60, 90, 120].map((n) => (
                        <option key={n} value={n}>
                          {n} 分钟
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {reminderMessage && (
                <p role="status" className="caption">
                  {reminderMessage}
                </p>
              )}
            </section>
            <section className="card">
              <div className="section-heading">
                <h2>趣味姿势打卡</h2>
                <label className="switch">
                  <input
                    type="checkbox"
                    aria-label="显示趣味姿势打卡"
                    disabled={!features.canEnablePose}
                    checked={features.pose}
                    onChange={(e) => {
                      const enabled = e.target.checked
                      setPoseEnabled(enabled)
                      void perform(async () => {
                        try {
                          await repo.setSetting('poseEnabled', enabled)
                        } catch (error) {
                          setPoseEnabled(!enabled)
                          throw error
                        }
                      })
                    }}
                  />
                  <span />
                </label>
              </div>
              {!features.canEnablePose && (
                <p className="caption">当前设备缺少相机接口或本地模型。可以手动记录。</p>
              )}
              <p className="muted">抬手做个小互动。手动记录一直可用，识别不验证真实饮水，画面不会上传。</p>
            </section>
            {features.localEdition ? (
              <>
                <BackupCenter today={today} />
                {habits('settings')}
              </>
            ) : (
              <section className="card">
                <h2>数据与备份</h2>
                <p className="muted">{sync.status.message}</p>
                <div className="action-grid">
                  <button
                    onClick={() => void exportJson(`健康喝水-${today}.json`, () => repo.exportFile(profile))}
                  >
                    导出 JSON 备份
                  </button>
                  <button
                    onClick={() => {
                      fileTarget.current = { profile, epoch: scope.current }
                      fileRef.current?.click()
                    }}
                  >
                    导入 JSON 备份
                  </button>
                  {profile === 'guest' && (
                    <button
                      onClick={() =>
                        void exportJson('健康喝水-迁移前原始数据.json', () => repo.originalBackup())
                      }
                    >
                      导出迁移前原文
                    </button>
                  )}
                  {features.legacyCloudImport && (
                    <button onClick={() => openCloud('legacy')}>导入旧云数据</button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  hidden
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    const target = fileTarget.current
                    e.target.value = ''
                    if (file && target)
                      void perform(async () => {
                        await preview(await readBackupFile(file), target)
                      })
                  }}
                />
                <p className="caption">
                  备份包含个人饮水记录，请保存在你信任的位置。旧数据迁移不会删除原数据库。
                </p>
              </section>
            )}
            {__CLOUD_ENABLED__ && !features.cloud && (
              <p className="card">此构建未配置云服务，记录和备份保存在本机。</p>
            )}
            {features.cloud && (
              <section className="card">
                <div className="section-heading">
                  <h2>账号与同步</h2>
                  {profile !== 'guest' && (
                    <button className="text-button" onClick={() => sync.retry()}>
                      重试同步
                    </button>
                  )}
                </div>
                <p role="status" className="muted">
                  {sync.status.message}
                </p>
                {profile === 'guest' ? (
                  <button className="primary" onClick={() => openCloud('login')}>
                    登录或注册
                  </button>
                ) : (
                  <>
                    <p className="caption">账号 {profile.slice(5, 13)}… · 游客资料独立保留</p>
                    <div className="action-grid">
                      <button onClick={() => setClaimOpen(true)}>认领本机游客记录</button>
                      <button onClick={() => void perform(importAccountLegacy)}>迁移此账号旧云记录</button>
                      <button
                        onClick={() =>
                          void perform(async (isCurrent) => {
                            const cloud = await import('./cloud/firebase')
                            if (!isCurrent()) return
                            await cloud.logout()
                            if (isCurrent()) switchProfile('guest')
                          }, '已退出，未同步记录仍保存在原账号中')
                        }
                      >
                        退出账号
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}
            {features.cloud && profile !== 'guest' && (
              <section className="card">
                <h2>一起保持规律</h2>
                <p className="muted">
                  选择加入后，只公开昵称与达标天数。个人自报数据，每天最多计一次，超额饮水不加分。
                </p>
                <label>
                  公开昵称
                  <input
                    maxLength={24}
                    value={draftNickname ?? board.nickname}
                    onChange={(e) => setDraftNickname(e.target.value)}
                  />
                </label>
                <div className="action-grid">
                  <button disabled={boardSaving} onClick={() => void changeBoard(!board.enabled)}>
                    {board.enabled ? '退出榜单' : '加入榜单'}
                  </button>
                  {board.enabled && (
                    <button disabled={boardSaving} onClick={() => void changeBoard(true)}>
                      更新昵称
                    </button>
                  )}
                  <button onClick={() => setBoardOpen(true)}>查看排行榜</button>
                </div>
              </section>
            )}
            {conflicts.length > 0 && (
              <section className="card warning">
                <h2>处理同步冲突</h2>
                <p>同一条记录在其他设备发生了变化；你的本地版本仍保留。</p>
                {conflicts.map((c) => (
                  <div className="conflict" key={c.id}>
                    <p>
                      {c.local.date} · 本地 {c.local.amountMl} ml / 云端{' '}
                      {c.remote.deleted ? '已删除' : `${c.remote.amountMl} ml`}
                    </p>
                    <button onClick={() => void perform(() => repo.resolveConflict(c, false))}>
                      采用云端版本
                    </button>
                    {!c.remote.deleted && (
                      <button onClick={() => void perform(() => repo.resolveConflict(c, true))}>
                        保留本地最新修改
                      </button>
                    )}
                    {c.remote.deleted && (
                      <p className="caption">删除优先。如果需要恢复，请采用云端后重新新增记录。</p>
                    )}
                  </div>
                ))}
              </section>
            )}
            <footer className="settings-footer">
              健康喝水 ·{' '}
              {features.localEdition
                ? '水滴生活 本地开发版'
                : __CLOUD_ENABLED__
                  ? '3.1 云功能预览'
                  : '3.0 离线版'}
              <br />
              一杯水，一点照顾。
            </footer>
          </>
        )}
      </main>
      <Navigation tab={tab} setTab={setTab} />
      {cupsOpen && (
        <CupManager
          cups={cups}
          onSave={(cup) => repo.saveCup(profile, cup)}
          onClose={() => setCupsOpen(false)}
        />
      )}
      {editor && (
        <Modal
          title={
            editor.entity ? '编辑饮水记录' : editor.source === 'pose' ? '动作完成，确认记录' : '记下一杯水'
          }
          onClose={() => {
            if (!saving) setEditor(undefined)
          }}
        >
          <form onSubmit={saveEditor}>
            {editorError && (
              <p role="alert" className="error">
                {editorError}
              </p>
            )}
            {editPreview ? (
              <>
                <ChangePreview plan={editPreview} />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditPreview(undefined)
                    setEditorError('')
                  }}
                >
                  返回编辑
                </button>
              </>
            ) : (
              <>
                <label>
                  饮水量（ml）
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    required
                    value={editor.amount}
                    onChange={(e) => setEditor({ ...editor, amount: e.target.value })}
                  />
                </label>
                {features.localEdition && !editor.entity && (
                  <label>
                    饮品
                    <select
                      aria-label="饮品"
                      value={editor.beverage ?? 'water'}
                      onChange={(e) => setEditor({ ...editor, beverage: e.target.value as KnownBeverage })}
                    >
                      {Object.entries(beverageNames)
                        .filter(([id]) => id !== 'legacy-unspecified')
                        .map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {editor.entity?.kind !== 'legacy' ? (
                  <label>
                    饮水时间（{editorZone}）
                    <input
                      type="datetime-local"
                      required
                      max={validZone ? inputTime(now, editorZone) : undefined}
                      value={editor.time}
                      onChange={(e) =>
                        setEditor({ ...editor, time: e.target.value, offsetChoice: undefined })
                      }
                    />
                  </label>
                ) : (
                  <p className="caption">这是旧版每日汇总，只修改总量，不推断饮水时间。</p>
                )}
                {features.localEdition && editor.entity?.kind === 'entry' && (
                  <label>
                    发生地时区（IANA）
                    <input
                      value={editorZone}
                      onChange={(e) =>
                        setEditor({ ...editor, timeZone: e.target.value, offsetChoice: undefined })
                      }
                    />
                  </label>
                )}
                {editorChoices.length > 1 && (
                  <label>
                    此时刻的时区偏移
                    <select
                      required
                      value={editor.offsetChoice ?? ''}
                      onChange={(e) => setEditor({ ...editor, offsetChoice: e.target.value })}
                    >
                      <option value="">请选择</option>
                      {editorChoices.map((c) => (
                        <option key={c.offset} value={c.offset}>
                          {offsetLabel(c.offset)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {editor.entity?.kind === 'entry' && editor.entity.date !== editor.time.slice(0, 10) && (
                  <p>
                    将从 {editor.entity.date} 移至 {editor.time.slice(0, 10)}，两天的合计会更新。
                  </p>
                )}
              </>
            )}
            <button className="primary full" disabled={saving || Boolean(editPreview?.problems.length)}>
              {saving ? '处理中…' : needsPreview && !editPreview ? '预览跨日修改' : '确认保存'}
            </button>
          </form>
        </Modal>
      )}
      {deleteTarget && (
        <Modal title="删除这条记录？" onClose={() => setDeleteTarget(undefined)}>
          <p>
            {deleteTarget.date} · {deleteTarget.amountMl} ml
          </p>
          <p className="muted">
            {features.cloud && profile !== 'guest'
              ? '删除后当天统计会重新计算，联网后会同步到其他设备。'
              : '删除后会重新计算当天合计。'}
          </p>
          <button
            className="danger full"
            onClick={() =>
              void perform(async (isCurrent) => {
                const version = await repo.remove(profile, deleteTarget.id, deleteTarget.version)
                if (isCurrent()) {
                  if (features.localEdition && version !== null) {
                    setUndo(undefined)
                    setRecovery({ kind: 'delete', id: deleteTarget.id, version })
                  }
                  setDeleteTarget(undefined)
                  if (undo === deleteTarget.id) setUndo(undefined)
                }
              }, '记录已删除')
            }
          >
            确认删除
          </button>
        </Modal>
      )}
      {importData && (
        <Modal title="确认导入备份" onClose={() => setImportData(undefined)}>
          <p>
            共 {importData.preview.total} 条：新增 {importData.preview.added} 条，相同{' '}
            {importData.preview.identical} 条，冲突 {importData.preview.conflicts} 条。
            {Boolean(importData.preview.enriched) && `另有 ${importData.preview.enriched} 条可补全饮品快照。`}
          </p>
          <p className="muted">
            导入到当前{profile === 'guest' ? '游客资料' : '账号'}
            。同日旧汇总不会相加，已删除的记录不会恢复，导入前的数据会留存备份。
          </p>
          <p className="caption">
            {Boolean(importData.preview.cupCount) && (
              <span>
                {' '}
                备份含 {importData.preview.cupCount} 只杯，{importData.preview.cupConflicts}{' '}
                只与当前设置不同。
              </span>
            )}
            {importData.freezeLegacyUid &&
              '确认导入并保存成功后，此账号旧版本将停止写入。冻结失败时可在同步状态中重试；旧云原始数据继续保留。'}
          </p>
          <button
            className="primary full"
            onClick={() => void perform(() => applyImport('keep'), '导入完成')}
          >
            导入并保留当前冲突版本
          </button>
          {(importData.preview.conflicts > 0 || Boolean(importData.preview.cupConflicts)) && (
            <button
              className="full"
              onClick={() => void perform(() => applyImport('replace'), '导入完成，原始版本已备份')}
            >
              冲突时采用备份版本
            </button>
          )}
        </Modal>
      )}
      {claimOpen && (
        <Modal title="认领本机游客记录" onClose={() => setClaimOpen(false)}>
          <p>仅在这些记录属于你时，将它们导入当前账号。游客原始资料继续保留，相同记录不会重复导入。</p>
          <button
            className="primary full"
            onClick={() =>
              void perform(async (isCurrent) => {
                await repo.claimGuest(profile)
                if (isCurrent()) setClaimOpen(false)
              }, '已认领，等待同步')
            }
          >
            这些记录属于我，确认导入
          </button>
        </Modal>
      )}
      <Suspense
        fallback={
          <div className="loading-overlay" role="status">
            正在加载…
          </div>
        }
      >
        {poseOpen && (
          <PoseCheckin
            onClose={() => setPoseOpen(false)}
            onConfirm={(source) => {
              setPoseOpen(false)
              openEditor({ amount: '250', time: inputTime(), source })
            }}
          />
        )}
        {cloudDialog && (
          <CloudPanel
            legacyOnly={cloudDialog.kind === 'legacy'}
            onClose={() => setCloudDialog(undefined)}
            onImport={(raw) => void perform(() => preview(raw, cloudDialog.target))}
            onLogin={(uid) => {
              if (current(cloudDialog.target)) switchProfile(`user:${uid}`)
            }}
          />
        )}
        {boardOpen && <Leaderboard onClose={() => setBoardOpen(false)} />}
      </Suspense>
    </div>
  )
}
