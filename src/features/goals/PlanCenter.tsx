import { useRef, useState } from 'react'
import { ledger } from '../../app/services'
import { shiftDate } from '../../core/dates'
import { parseMl } from '../../core/drink-contract'
import { errorMessage } from '../../core/error'
import {
  evaluationLabel,
  planLabel,
  type GoalEvaluation,
  type PlanAction,
  type PlanInput,
  type PlanPreview,
  type PlanRevision,
  type PlanScope,
  type TimelineItem,
} from '../../core/plans'
import { Modal } from '../../ui/Modal'

interface Props {
  today: string
  evaluation?: GoalEvaluation
  plans: TimelineItem[]
  journal: PlanRevision[]
}
export function PlanCenter({ today, evaluation, plans, journal }: Props) {
  const [date, setDate] = useState(shiftDate(today, 1)),
    [mode, setMode] = useState<PlanInput['mode']>('target'),
    [scope, setScope] = useState<PlanScope>('water'),
    [amount, setAmount] = useState(''),
    [meaning, setMeaning] = useState<'reference' | 'limit'>('reference')
  const [editing, setEditing] = useState<TimelineItem>(),
    [preview, setPreview] = useState<PlanPreview>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const opener = useRef<HTMLElement | null>(null),
    form = useRef<HTMLHeadingElement>(null)
  const next = plans.find((p) => p.date > today)
  function draft(p?: TimelineItem, kind: PlanInput['mode'] = 'target') {
    setEditing(p)
    setDate(p?.date ?? shiftDate(today, 1))
    setMode(p?.mode ?? kind)
    setScope(p?.scope === 'known' ? 'known' : 'water')
    setAmount(p?.amountMl ? String(p.amountMl) : '')
    setMeaning(p?.meaning ?? 'reference')
    setNotice('')
    setError('')
    form.current?.focus()
  }
  async function inspect(cancel?: TimelineItem) {
    if (busy) return
    opener.current = document.activeElement as HTMLElement
    setBusy(true)
    setError('')
    setNotice('')
    try {
      let action: PlanAction
      if (cancel) action = { kind: 'cancel', id: cancel.id, revision: cancel.revision }
      else {
        const input: PlanInput =
          mode === 'paused'
            ? { date, mode, scope: null, meaning: null, amountMl: null }
            : mode === 'medical'
              ? {
                  date,
                  mode,
                  scope,
                  amountMl: amount ? parseMl(amount) : null,
                  meaning: amount ? meaning : null,
                }
              : { date, mode, scope, amountMl: parseMl(amount), meaning: null }
        action = editing
          ? { kind: 'edit', id: editing.id, revision: editing.revision, input }
          : { kind: 'create', input }
      }
      setPreview(
        await ledger.previewPlan({
          id: crypto.randomUUID(),
          binding: await ledger.currentBinding('guest'),
          action,
        }),
      )
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  async function confirm() {
    if (!preview || busy) return
    setBusy(true)
    setError('')
    try {
      await ledger.commitPlan(preview)
      setPreview(undefined)
      draft()
      setNotice('计划已保存')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function dismiss() {
    if (!busy) {
      setPreview(undefined)
      setError('')
    }
  }
  return (
    <section
      data-update-busy={busy}
      data-update-draft={
        !!editing ||
        !!preview ||
        !!amount ||
        mode !== 'target' ||
        scope !== 'water' ||
        meaning !== 'reference' ||
        date !== shiftDate(today, 1)
      }
      className="card plan-center"
      aria-label="我的计划"
    >
      <h2>我的计划</h2>
      <p>
        今天 {today} · {evaluation ? evaluationLabel(evaluation) : '正在读取'}
      </p>
      <p>{next ? '下一项 ' + next.date + ' · ' + planLabel(next) : '暂无未来计划'}</p>
      <h3 id="goal-settings" tabIndex={-1} ref={form}>
        每天的饮水目标
      </h3>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void inspect()
        }}
      >
        <label>
          计划模式
          <select value={mode} onChange={(e) => setMode(e.target.value as PlanInput['mode'])}>
            <option value="target">普通目标</option>
            <option value="paused">暂停目标</option>
            <option value="medical">医嘱记录</option>
          </select>
        </label>
        <label>
          生效日期
          <input
            type="date"
            required
            value={date}
            min={plans.length || journal.length ? shiftDate(today, 1) : today}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <p className="caption">新设置生效日期 {date}（设备当地日期）</p>
        {mode !== 'paused' && (
          <>
            <label>
              统计口径
              <select value={scope} onChange={(e) => setScope(e.target.value as PlanScope)}>
                <option value="water">仅白水</option>
                <option value="known">全部已知非酒精饮品</option>
              </select>
            </label>
            {scope === 'known' && (
              <p className="caption">计入白水、气泡水、茶、咖啡、奶和其他已标明的非酒精饮品。</p>
            )}
            {mode === 'medical' && (
              <label>
                数值含义
                <select value={meaning} onChange={(e) => setMeaning(e.target.value as 'reference' | 'limit')}>
                  <option value="reference">参考值</option>
                  <option value="limit">上限</option>
                </select>
              </label>
            )}
            <label>
              {mode === 'medical' ? '自填医嘱数值（可空，mL）' : '目标（ml）'}
              <input
                inputMode="numeric"
                required={mode === 'target'}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
          </>
        )}
        {mode === 'medical' && <p>只记录已有医嘱和实际量。可留空；确认后现在先暂停普通催饮提醒。</p>}
        <button className="primary" disabled={busy}>
          {editing ? '预览计划修改' : '预览计划'}
        </button>
        {editing && (
          <button type="button" onClick={() => draft()}>
            退出修改
          </button>
        )}
      </form>
      {error && !preview && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <h3>计划时间线</h3>
      {plans.length === 0 && <p>尚未设置计划，可随时只记录。</p>}
      <ol>
        {plans.map((p) => (
          <li key={p.id}>
            <strong>{p.date}</strong> · {planLabel(p)} · 修订 {p.revision}
            {p.date > today && p.scope !== 'v3-total' && (
              <div>
                <button disabled={busy} onClick={() => draft(p)}>
                  修改 {p.date}
                </button>{' '}
                <button disabled={busy} onClick={() => void inspect(p)}>
                  取消 {p.date} 计划
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {evaluation?.mode === 'paused' || next?.mode === 'paused' ? (
        <button onClick={() => draft()}>安排恢复目标</button>
      ) : null}
      {journal.length > 0 && (
        <details>
          <summary>查看修订和取消记录</summary>
          <ol>
            {journal.map((p) => (
              <li key={p.id + ':' + p.revision}>
                {p.date} · {planLabel(p)} · {p.deleted ? '已取消' : '已保存'} · 修订 {p.revision} · {p.zone}
              </li>
            ))}
          </ol>
        </details>
      )}
      {preview && (
        <Modal title="确认计划变更" onClose={dismiss} returnFocus={opener}>
          <p>
            {preview.revision.date} · {planLabel(preview.revision)}
            {preview.revision.deleted ? ' · 将取消' : ''}
          </p>
          <p>
            影响从 {preview.after.date} 至{' '}
            {preview.until ? '下一项 ' + preview.until + ' 生效前' : '下一项计划生效前'}。
          </p>
          {preview.impacts.map((d) => (
            <div key={d.date}>
              <strong>{d.date}</strong>
              <p>变更前 {evaluationLabel(d.before)}</p>
              <p>变更后 {evaluationLabel(d.after)}</p>
            </div>
          ))}
          <p>
            该日已记录总量 {preview.before.totalRecordedMl} mL。创建时区 {preview.zone}。
          </p>
          <p>
            {preview.hold
              ? '确认后现在先暂停普通提醒。取消或恢复目标后需手动开启。'
              : '此次变更保留现有提醒作息。暂停目标期间仍可按原作息提醒。'}
          </p>
          {error && <p role="alert">{error}</p>}
          <button onClick={dismiss} disabled={busy}>
            返回修改
          </button>
          <button className="primary" onClick={() => void confirm()} disabled={busy}>
            确认保存计划
          </button>
        </Modal>
      )}
    </section>
  )
}
