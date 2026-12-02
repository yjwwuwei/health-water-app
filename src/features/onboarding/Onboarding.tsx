import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ledger } from '../../app/services'
import { parseMl } from '../../core/drink-contract'
import { errorMessage } from '../../core/error'
import type { HabitChoice, HabitView } from '../../core/onboarding'
import { CupIcon } from '../cups/CupShelf'
import { Modal } from '../../ui/Modal'
import type { ReminderConfig } from '../../core/types'

type Props = {
  location: 'today' | 'settings'
  backup: () => void
  goalSettings: () => void
  native: boolean
  nativeOnly?: ReminderConfig
  enable: (view: HabitView, id: string, active: () => boolean) => Promise<void>
}
const read = async () => ledger.onboarding(await ledger.currentBinding('guest'))
function Options({
  view,
  native,
  save,
  busy,
  goalSettings,
}: {
  view: HabitView
  native: boolean
  save: (choice: HabitChoice) => void
  busy: boolean
  goalSettings: () => void
}) {
  const [cup, setCup] = useState(''),
    [label, setLabel] = useState(''),
    [amount, setAmount] = useState(''),
    [error, setError] = useState('')
  function confirm() {
    try {
      setError('')
      if (view.step === 'goal') save({ kind: 'goal', amountMl: parseMl(amount), date: view.date })
      else if (cup === 'custom') {
        if (!label.trim()) throw new Error('请输入杯子名称')
        save({ kind: 'custom', label: label.trim(), capacityMl: parseMl(amount) })
      } else if (cup) save({ kind: 'cup', cupId: cup.slice(4) })
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const chosen = view.cups.find((c) => 'cup:' + c.id === cup)
  return (
    <>
      {view.step === 'cup' && (
        <>
          <p>选择后会收藏到首页首位。这里只设置杯子，饮水量仍由你点击记录。</p>
          <label>
            常用杯选择
            <select value={cup} onChange={(e) => setCup(e.target.value)}>
              <option value="">请选择</option>
              {view.cups
                .filter((c) => c.archivedAt === null)
                .map((c) => (
                  <option key={c.id} value={'cup:' + c.id}>
                    {c.label} · {c.capacityMl} mL
                  </option>
                ))}
              <option value="custom">新建自定义杯</option>
            </select>
          </label>
          {chosen && (
            <p className="habit-cup-preview">
              <CupIcon icon={chosen.icon} />
              {chosen.label} · {chosen.capacityMl} mL
            </p>
          )}
          {cup === 'custom' && (
            <>
              <label>
                杯子名称
                <input value={label} maxLength={32} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <label>
                杯子容量（mL）
                <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
            </>
          )}
          <button className="primary" disabled={busy || !cup} onClick={confirm}>
            保存常用杯
          </button>
        </>
      )}
      {view.step === 'goal' && (
        <>
          {view.goal || view.goalTombstone || view.planManaged ? (
            <>
              <p>
                {view.goal
                  ? '已有目标 ' + view.goal.amountMl + ' mL，生效日期 ' + view.goal.date + '。'
                  : view.planManaged
                    ? '已有个人计划。'
                    : '今天的目标已有删除记录。'}{' '}
                现有计划由目标设置管理。
              </p>
              <button onClick={goalSettings} disabled={busy}>
                查看目标设置
              </button>
            </>
          ) : (
            <>
              <p>可按自己的需要填写，也可以一直只记录饮水。</p>
              <label>
                首个目标（mL）
                <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <p>生效日期 {view.date}（本地日期）</p>
              <p>今天已记录 {view.goalRecordedMl ?? 0} mL，将按饮品总量计入。</p>
              <button className="primary" disabled={busy || !amount} onClick={confirm}>
                确认从 {view.date} 生效
              </button>
            </>
          )}
        </>
      )}
      {view.step === 'reminder' && (
        <>
          {native ? (
            <>
              <p>
                当前清醒时段 {view.reminders.start}–{view.reminders.end}，间隔{' '}
                {view.reminders.intervalMinutes} 分钟，可在设置中调整。
              </p>
              {view.medicalHold ? (
                <p>医嘱计划已暂停普通提醒。</p>
              ) : view.reminders.enabled ? (
                <p>已保存原有提醒偏好，系统投递状态可在提醒设置中查看。</p>
              ) : (
                <>
                  <p>开启时会检查系统通知权限。</p>
                  <button className="primary" disabled={busy} onClick={() => save({ kind: 'enable' })}>
                    开启提醒
                  </button>
                </>
              )}
            </>
          ) : (
            <p>此平台没有可用的原生后台提醒，可以继续记录。</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
const stepNames = { cup: '选择常用杯', goal: '设置个人目标', reminder: '饮水提醒' }
export function Onboarding({ location, backup, goalSettings, native, nativeOnly, enable }: Props) {
  const [entry, setEntry] = useState<HabitView>(),
    [draft, setDraft] = useState<{ view: HabitView; key: string }>()
  const [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0)
  const epoch = useRef(0),
    pending = useRef(false),
    opener = useRef<HTMLElement | null>(null)
  const command = useRef<{ signature: string; id: string } | undefined>(undefined)
  const instructions = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    if (!draft) return
    const field = instructions.current?.closest('dialog')?.querySelector<HTMLElement>('input, select')
    ;(field ?? instructions.current)?.focus()
  }, [draft])
  useEffect(() => {
    let serial = 0,
      active = true
    const refresh = () => {
      const n = ++serial
      void read()
        .then((v) => {
          if (active && n === serial) {
            setEntry(v)
            setLoadError('')
          }
        })
        .catch((e) => {
          if (active && n === serial) {
            setEntry(undefined)
            setLoadError(errorMessage(e))
          }
        })
    }
    refresh()
    const off = ledger.subscribe(refresh)
    const invalidate = () => {
      epoch.current++
    }
    return () => {
      active = false
      invalidate()
      off()
    }
  }, [attempt])
  function open(v: HabitView) {
    const view = !v.remindersStored && nativeOnly ? { ...v, reminders: nativeOnly } : v
    setDraft({ view, key: crypto.randomUUID() })
    command.current = undefined
    setError('')
  }
  function close() {
    epoch.current++
    pending.current = false
    setBusy(false)
    setDraft(undefined)
    setError('')
  }
  function focusShelf() {
    requestAnimationFrame(() => document.getElementById('shelf-heading')?.focus())
  }
  async function save(view: HabitView, choice: HabitChoice) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    const token = ++epoch.current,
      active = () => token === epoch.current
    const signature = JSON.stringify([view.revision, choice])
    if (command.current?.signature !== signature) command.current = { signature, id: crypto.randomUUID() }
    try {
      if (choice.kind === 'enable') await enable(view, command.current.id, active)
      else await ledger.saveOnboarding(view, command.current.id, choice)
      if (!active()) return
      if (choice.kind === 'finish' || view.step === 'reminder') {
        setDraft(undefined)
        if (location === 'today') focusShelf()
      } else {
        const v = await read()
        if (active()) open(v)
      }
    } catch (e) {
      if (active()) setError(errorMessage(e))
    } finally {
      if (active()) {
        pending.current = false
        setBusy(false)
      }
    }
  }
  async function reopen() {
    const token = ++epoch.current
    try {
      const v = await read()
      if (token === epoch.current) open(v)
    } catch (e) {
      if (token === epoch.current) setError(errorMessage(e))
    }
  }
  const home = location === 'today'
  if (!draft && !loadError && home && !entry?.invite) return null
  return (
    <section data-update-busy={busy} className="card habits" aria-label="入门设置">
      {(!home || entry?.invite || loadError) && (
        <>
          <h2>{home ? '从一只常用杯开始' : '入门设置'}</h2>
          {home && <p>无需登录，随时可以记水。杯子、目标和提醒都可按需设置。</p>}
          {entry && (
            <div className="habit-actions">
              {home && (
                <button disabled={busy} onClick={() => void save(entry, { kind: 'finish' })}>
                  直接开始记录
                </button>
              )}
              <button
                disabled={busy}
                onClick={(e) => {
                  opener.current = e.currentTarget
                  void reopen()
                }}
              >
                {home ? '设置我的习惯' : '重新查看入门设置'}
              </button>
              {home && <button onClick={backup}>已有备份？导入</button>}
            </div>
          )}
          {loadError && (
            <>
              <p role="alert">{loadError}。仍可直接记录。</p>
              <button onClick={() => setAttempt((n) => n + 1)}>重试读取入门设置</button>
            </>
          )}
          {!draft && error && <p role="alert">{error}</p>}
        </>
      )}
      {draft && (
        <Modal title={stepNames[draft.view.step]} onClose={close} returnFocus={opener}>
          <p className="caption" tabIndex={-1} ref={instructions}>
            每步可跳过。退出会保留已经确认的设置，未保存的输入会丢弃。
          </p>
          <Options
            key={draft.key}
            view={draft.view}
            native={native}
            busy={busy}
            goalSettings={() => {
              close()
              goalSettings()
            }}
            save={(c) => void save(draft.view, c)}
          />
          {busy && <p role="status">正在确认设置…</p>}
          {error && (
            <>
              <p role="alert">{error}</p>
              <button disabled={busy} onClick={() => void reopen()}>
                重新读取当前设置
              </button>
            </>
          )}
          <div className="habit-actions">
            <button
              disabled={busy}
              onClick={() => void save(draft.view, { kind: 'skip', step: draft.view.step })}
            >
              {draft.view.step === 'cup'
                ? '跳过选杯'
                : draft.view.step === 'goal'
                  ? '跳过目标'
                  : '完成入门设置'}
            </button>
            <button onClick={close}>暂时退出</button>
          </div>
        </Modal>
      )}
    </section>
  )
}
