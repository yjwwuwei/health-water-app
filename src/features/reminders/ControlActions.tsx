import { useState } from 'react'
import { defaultGuard, reasons } from '../../core/reminder-rhythm'
import { pauseEnd, type ControlKind, type ControlCommand } from '../../core/reminder-control'
import { errorMessage } from '../../core/error'
import { wallTime, offsetLabel, wallTimeChoices } from '../../core/wall-time'
import { executeControl, saveGuard, type ControlSnapshot } from './control-state'

const labels = {
  hour: '暂停 1 小时',
  today: '今日不再提醒',
  until: '暂停到指定时刻',
  resume: '提前恢复',
  snooze: '稍后 15 分钟',
  cancelSnooze: '取消稍后',
}
const fmt = (at: number) => new Date(at).toLocaleString('zh-CN')
type Preview = { snapshot: ControlSnapshot; text: string } & (
  { command: ControlCommand } | { guard: typeof defaultGuard; id: string }
)

export function ControlActions({
  s,
  busy,
  run,
  active,
}: {
  s: ControlSnapshot
  busy: boolean
  run: (work: (s: ControlSnapshot) => Promise<string>) => Promise<void>
  active: () => boolean
}) {
  const guard = s.config.guard ?? defaultGuard
  const native = !!s.status,
    state = s.bound ? s.status?.control : undefined
  const history = s.bound ? s.status?.history : undefined
  const pause = history?.pausedUntil ?? 0,
    snooze = history?.snoozeAt ?? 0
  const [wall, setWall] = useState(() => wallTime(s.now + 3600000, s.view.zone))
  const [offset, setOffset] = useState('')
  const [minutes, setMinutes] = useState(guard.cooldownMinutes)
  const [limit, setLimit] = useState(guard.dailyLimit)
  const [draft, setDraft] = useState<Preview>(),
    [problem, setProblem] = useState('')
  const choices = wallTimeChoices(wall, s.view.zone)
  const preview =
    draft &&
    draft.snapshot.view.facts.scope === s.view.facts.scope &&
    draft.snapshot.config.revision === s.config.revision &&
    draft.snapshot.status?.generation === s.status?.generation &&
    draft.snapshot.status?.control?.revision === state?.revision
      ? draft
      : undefined
  function edit() {
    setDraft(undefined)
    setProblem('')
  }
  function prepare(kind: ControlKind) {
    edit()
    if (!state || !s.synced) return
    try {
      const command: ControlCommand = {
        kind,
        id: crypto.randomUUID(),
        scope: s.view.facts.scope,
        generation: s.status!.generation!,
        revision: state.revision,
      }
      let text = labels[kind]
      if (kind === 'hour' || kind === 'today' || kind === 'until') {
        const until = pauseEnd(kind, s.now, s.view.zone, wall, offset)
        command.zone = s.view.zone
        if (kind !== 'hour') command.until = until
        text +=
          ' · ' + (kind === 'hour' ? '确认起 60 分钟，预计 ' : '') + fmt(until) + '（' + s.view.zone + '）'
      }
      if (kind === 'snooze') {
        command.event = state.event
        text += '，届时按最新作息和防打扰规则判断'
      }
      if (kind === 'resume') text += '，普通提醒开关及医嘱保护继续生效'
      setDraft({ snapshot: s, command, text })
    } catch (e) {
      setProblem(errorMessage(e))
    }
  }
  return (
    <>
      <h3>暂停与稍后</h3>
      {native ? (
        <>
          <p>
            暂停 ·{' '}
            {state
              ? pause > s.now
                ? '至 ' + fmt(pause) + '（当前当地时间，设置时区 ' + state.zone + '）'
                : '当前未暂停'
              : '状态未知'}
          </p>
          <p>
            稍后 · {snooze > 0 ? fmt(snooze) + ' 起重新判断' : state ? '未设置' : '状态未知'}
            {snooze > 0 &&
              (s.snoozeReason || s.status?.reason) &&
              ' · ' + reasons[(s.snoozeReason ?? s.status!.reason)!]}
          </p>
          <fieldset disabled={busy || !state || !s.synced}>
            <legend>选择操作后确认</legend>
            <div className="control-buttons">
              {(['hour', 'today'] as const).map((k) => (
                <button key={k} onClick={() => prepare(k)}>
                  {labels[k]}
                </button>
              ))}
              <button disabled={!pause} onClick={() => prepare('resume')}>
                {labels.resume}
              </button>
            </div>
            <label>
              当地日期和时刻
              <input
                type="datetime-local"
                value={wall}
                onChange={(e) => {
                  edit()
                  setWall(e.target.value)
                  setOffset('')
                }}
              />
            </label>
            {choices.length > 1 && (
              <label>
                重复时刻的偏移
                <select
                  value={offset}
                  onChange={(e) => {
                    edit()
                    setOffset(e.target.value)
                  }}
                >
                  <option value="">请选择</option>
                  {choices.map((c) => (
                    <option key={c.at} value={c.offset}>
                      {offsetLabel(c.offset)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="control-buttons">
              <button onClick={() => prepare('until')}>{labels.until}</button>
              <button
                disabled={!state?.event || !!pause || !s.config.enabled || !!snooze}
                onClick={() => prepare('snooze')}
              >
                {labels.snooze}
              </button>
              <button disabled={!snooze} onClick={() => prepare('cancelSnooze')}>
                {labels.cancelSnooze}
              </button>
            </div>
          </fieldset>
        </>
      ) : (
        <p>暂停与稍后控制可在 Android 安装版使用。</p>
      )}
      <h3>防打扰</h3>
      {history && history.countDay === s.view.date && history.count >= guard.dailyLimit && (
        <p>今日发送已达上限，等下一允许窗口后再提醒。</p>
      )}
      <p>
        每次明确记水后冷却 {guard.cooldownMinutes} 分钟，每天最多 {guard.dailyLimit}{' '}
        条普通提醒。稍后也受静音与上限约束。未点通知不会被记为忽略。
      </p>
      <fieldset disabled={busy || (native && !s.synced)}>
        <legend>调整频率</legend>
        <label>
          记水后冷却
          <select
            value={minutes}
            onChange={(e) => {
              edit()
              setMinutes(Number(e.target.value))
            }}
          >
            {[30, 60, 120].map((n) => (
              <option key={n} value={n}>
                {n} 分钟
              </option>
            ))}
          </select>
        </label>
        <label>
          每日发送上限
          <select
            value={limit}
            onChange={(e) => {
              edit()
              setLimit(Number(e.target.value))
            }}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} 条
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            setProblem('')
            setDraft({
              snapshot: s,
              id: crypto.randomUUID(),
              guard: { cooldownMinutes: minutes, dailyLimit: limit },
              text: '记水后冷却 ' + minutes + ' 分钟，每天最多 ' + limit + ' 条；已用次数继续计入。',
            })
          }}
        >
          预览防打扰调整
        </button>
      </fieldset>
      {problem && <p role="alert">{problem}</p>}
      {preview && (
        <div className="control-confirm">
          <p role="status">{preview.text}</p>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const text =
                  'command' in preview
                    ? await executeControl(preview.snapshot, preview.command, active)
                    : await saveGuard(preview.snapshot, preview.guard, preview.id, active)
                setDraft(undefined)
                return text
              })
            }
          >
            确认控制
          </button>
          <button disabled={busy} onClick={edit}>
            取消调整
          </button>
        </div>
      )}
    </>
  )
}
