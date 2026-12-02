import { useRef, useState, useEffect } from 'react'
import { equal } from '../../core/backup'
import { ledger } from '../../app/services'
import { errorMessage } from '../../core/error'
import { localDate, shiftDate } from '../../core/dates'
import {
  candidates,
  dailyRhythm,
  defaultGuard,
  decideRhythm,
  emptyHistory,
  reasons,
  rhythmCalendar,
  validateRhythm,
  scheduleOf,
  slotReason,
  weekdays,
  type Rhythm,
  type RhythmInput,
  type RhythmWindow,
  type RhythmHistory,
} from '../../core/reminder-rhythm'
import type { Profile, ReminderConfig } from '../../core/types'
import type { ReminderView } from '../../data/reminder-rhythm'
import { Modal } from '../../ui/Modal'
import { lockReminders } from './reminder-settings'
import { reminderStatus } from '../../platform/reminders'

const names = ['一', '二', '三', '四', '五', '六', '日']
const row = (days: number[], start: string, end: string): RhythmWindow => ({ days: [...days], start, end })
function weekPreview(
  view: ReminderView,
  draft: Rhythm,
  interval: number,
  now: number,
  history: RhythmHistory,
) {
  const i: RhythmInput = {
    now,
    zone: view.zone,
    facts: view.facts,
    guard: view.saved?.guard,
    generation: view.saved?.revision ?? 0,
    rhythm: draft,
    interval,
    enabled: true,
    permission: true,
    channel: true,
    history,
  }
  const calendar = rhythmCalendar(i)
  const time = new Intl.DateTimeFormat('zh-CN', {
    timeZone: view.zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const summary = decideRhythm(i)
  const days = Array.from({ length: 7 }, (_, n) => {
    const date = shiftDate(view.date, n),
      visible: string[] = [],
      omitted = new Set<string>()
    const start = ((new Date(date + 'T12:00Z').getUTCDay() + 6) % 7) * 1440
    if (!calendar.awake.subarray(start, start + 1440).some(Boolean)) omitted.add('当天没有清醒区间')
    if (calendar.quiet.subarray(start, start + 1440).some(Boolean)) omitted.add('静音区间内不提醒')
    const remaining = Math.max(
      0,
      (i.guard ?? defaultGuard).dailyLimit - (history.countDay === date ? history.count : 0),
    )
    for (const at of candidates(i, calendar, date)) {
      if (at <= now) continue
      const reason = view.facts.hold
        ? 'MEDICAL'
        : at <= history.lastSentAt
          ? 'CLOCK'
          : slotReason(i, at, calendar)
      if (reason) omitted.add(reasons[reason])
      else if (at < history.snoozeAt) omitted.add('等待稍后提醒')
      else if (visible.length >= remaining) omitted.add('预计超过当日发送上限')
      else visible.push(time.format(at))
    }
    return { date, times: visible.join('、') || '没有候选时刻', why: [...omitted].join('、') }
  })
  return { summary: reasons[summary.reason], days }
}
export function RhythmEditor({
  profile,
  config,
  native,
}: {
  profile: Profile
  config: ReminderConfig
  native: boolean
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const saving = useRef(false)
  const [base, setBase] = useState<{ view: ReminderView; config: ReminderConfig }>()
  const [draft, setDraft] = useState(() => ({ rhythm: scheduleOf(config), interval: config.intervalMinutes }))
  const { rhythm, interval } = draft
  const [lastPreview, setLastPreview] = useState<{
    view: ReminderView
    id: string
    draft: typeof draft
    week: ReturnType<typeof weekPreview>
  }>()
  const preview = lastPreview?.draft === draft ? lastPreview : undefined
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!preview) return
    const check = () => {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (zone !== preview.view.zone || localDate(Date.now(), zone) !== preview.view.date) {
        setMessage('日期或时区已变化，请重新预览')
        setLastPreview(undefined)
      }
    }
    const timer = window.setInterval(check, 15000)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [preview])
  async function open() {
    setBusy(true)
    try {
      const view = await ledger.reminderView(profile)
      const baseline = view.saved ?? (native ? (await reminderStatus()).config : config) ?? config
      validateRhythm(scheduleOf(baseline), baseline.intervalMinutes)
      setDraft({ rhythm: structuredClone(scheduleOf(baseline)), interval: baseline.intervalMinutes })
      setLastPreview(undefined)
      setMessage('')
      setNotice('')
      setBase({ view, config: baseline })
    } catch (e) {
      setNotice(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function change(next: Rhythm, minutes = interval) {
    if (saving.current) return
    setDraft({ rhythm: next, interval: minutes })
    setMessage('')
  }
  async function inspect() {
    if (!base) return
    setBusy(true)
    try {
      const now = Date.now(),
        view = await ledger.reminderView(profile, now)
      if (view.facts.scope !== base.view.facts.scope || !equal(view.saved, base.view.saved))
        throw new Error('已保存的作息或资料有变化，请关闭后重新编辑')
      const history = native ? ((await reminderStatus()).history ?? emptyHistory) : emptyHistory
      const week = weekPreview(view, rhythm, interval, now, history)
      setLastPreview({ view, id: crypto.randomUUID(), draft, week })
      setMessage('')
    } catch (e) {
      setLastPreview(undefined)
      setMessage(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (!base || !preview || saving.current) return
    // Claim this draft before React paints the disabled controls.
    saving.current = true
    setBusy(true)
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (zone !== preview.view.zone || localDate(Date.now(), zone) !== preview.view.date)
        throw new Error('日期或时区已变化，请重新预览')
      await lockReminders(async () => {
        if (native && !preview.view.saved && !equal((await reminderStatus()).config, base.config))
          throw new Error('系统作息已变化，请重新打开设置')
        await ledger.saveRhythm(
          preview.view,
          base.config,
          preview.draft.rhythm,
          preview.draft.interval,
          preview.id,
        )
      })
      setNotice(native ? '本机作息已保存，执行状态见系统回读。' : '本机作息已保存。网页版仅提供预览。')
      setBase(undefined)
    } catch (e) {
      setMessage(errorMessage(e))
      setLastPreview(undefined)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const update = (kind: 'awake' | 'quiet', index: number, value: RhythmWindow) =>
    change({ ...rhythm, [kind]: rhythm[kind].map((w, n) => (index === n ? value : w)) })
  return (
    <div data-update-busy={busy} className="rhythm-settings">
      <p>
        {config.rhythm
          ? config.rhythm.version !== 1
            ? reasons.VERSION
            : config.rhythm.awake.length + ' 个清醒区间 · ' + config.rhythm.quiet.length + ' 个静音区间'
          : '每天 ' + config.start + '–' + config.end}{' '}
        · 每 {config.intervalMinutes} 分钟
      </p>
      <button ref={trigger} onClick={() => void open()} disabled={busy}>
        编辑作息与预览
      </button>
      {notice && <p role="status">{notice}</p>}
      {base && (
        <Modal
          title="我的提醒作息"
          returnFocus={trigger}
          onClose={() => {
            if (!busy) setBase(undefined)
          }}
        >
          <p className="muted">
            按设备时区 {preview?.view.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}{' '}
            执行。跨午夜区间归开始的星期，饮水记录仍归原日期。
          </p>
          <div className="rhythm-presets">
            <button disabled={busy} onClick={() => change(dailyRhythm('09:00', '21:00'))}>
              每天一致
            </button>
            <button
              disabled={busy}
              onClick={() =>
                change({
                  version: 1,
                  awake: [row(weekdays.slice(0, 5), '08:00', '20:00'), row([6, 7], '10:00', '19:00')],
                  quiet: [row(weekdays.slice(0, 5), '12:00', '13:30')],
                })
              }
            >
              工作日与休息日
            </button>
            <button
              disabled={busy}
              onClick={() =>
                change({
                  version: 1,
                  awake: [row([1, 2, 3, 4, 5], '22:00', '06:00')],
                  quiet: [row([2, 3, 4, 5, 6], '01:00', '02:00')],
                })
              }
            >
              夜班示例
            </button>
          </div>
          {(['awake', 'quiet'] as const).map((kind) => {
            const label = kind === 'awake' ? '清醒' : '静音'
            return (
              <section key={kind}>
                <h3>{label}区间</h3>
                {rhythm[kind].map((w, index) => (
                  <fieldset key={index} className="rhythm-window" disabled={busy}>
                    <legend>
                      {label} {index + 1}
                    </legend>
                    <div className="rhythm-days">
                      {weekdays.map((d) => (
                        <label key={d}>
                          <input
                            type="checkbox"
                            checked={w.days.includes(d)}
                            onChange={() =>
                              update(kind, index, {
                                ...w,
                                days: w.days.includes(d)
                                  ? w.days.filter((x) => x !== d)
                                  : [...w.days, d].sort(),
                              })
                            }
                          />
                          周{names[d - 1]}
                        </label>
                      ))}
                    </div>
                    <div className="rhythm-times">
                      {(['start', 'end'] as const).map((field) => (
                        <label key={field}>
                          {field === 'start' ? '开始' : '结束'}
                          <input
                            type="time"
                            value={w[field]}
                            onChange={(e) => update(kind, index, { ...w, [field]: e.target.value })}
                          />
                        </label>
                      ))}
                      <button
                        onClick={() =>
                          change({ ...rhythm, [kind]: rhythm[kind].filter((_, n) => n !== index) })
                        }
                      >
                        移除{label} {index + 1}
                      </button>
                    </div>
                  </fieldset>
                ))}
                <button
                  disabled={busy || rhythm[kind].length >= 8}
                  onClick={() =>
                    change({
                      ...rhythm,
                      [kind]: [
                        ...rhythm[kind],
                        row(
                          weekdays,
                          kind === 'awake' ? '09:00' : '12:00',
                          kind === 'awake' ? '18:00' : '13:00',
                        ),
                      ],
                    })
                  }
                >
                  添加{label}区间
                </button>
              </section>
            )
          })}
          <label>
            提醒间隔
            <select disabled={busy} value={interval} onChange={(e) => change(rhythm, Number(e.target.value))}>
              {[30, 60, 90, 120].map((n) => (
                <option key={n} value={n}>
                  {n} 分钟
                </option>
              ))}
            </select>
          </label>
          <p className="caption">
            每类最多 8 个区间。记录后冷却 30 分钟，每日最多 4 次，通知可稍后 15 分钟。作息只保存在本设备。
          </p>
          <button disabled={busy} onClick={() => void inspect()}>
            预览未来 7 天
          </button>
          {preview && (
            <section aria-label="七天作息预览">
              <h3>七天作息预览</h3>
              <p>按当前账本、假设通知已开启计算。{preview.week.summary}。系统节电可能延后送达。</p>
              <ol className="rhythm-preview">
                {preview.week.days.map((d) => (
                  <li key={d.date}>
                    <strong>{d.date}</strong> {d.times}
                    {d.why && <small> · {d.why}</small>}
                  </li>
                ))}
              </ol>
              <button className="primary" disabled={busy} onClick={() => void save()}>
                保存本机作息
              </button>
            </section>
          )}
          {message && <p role="alert">{message}</p>}
          <button disabled={busy} onClick={() => setBase(undefined)}>
            取消编辑
          </button>
        </Modal>
      )}
    </div>
  )
}
