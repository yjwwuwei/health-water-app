import { useEffect, useRef, useState } from 'react'
import { ledger } from '../../app/services'
import { errorMessage } from '../../core/error'
import { offsetMinutes } from '../../core/drink-contract'
import { offsetLabel, wallTime } from '../../core/wall-time'
import type { HistoryPreview, Occurrence, SnapshotInfo, TargetVersion } from '../../core/history'
import type { Profile } from '../../core/types'
import { Modal } from '../../ui/Modal'

function timeText(entry: Occurrence) {
  return (
    wallTime(entry.occurredAt, entry.timeZone).replace('T', ' ') +
    ' ' +
    entry.timeZone +
    ' (' +
    offsetLabel(offsetMinutes(entry.occurredAt, entry.timeZone)) +
    ')'
  )
}
export function ChangePreview({ plan }: { plan: HistoryPreview }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [plan])
  return (
    <div className="history-preview">
      {plan.problems.length > 0 && (
        <div role="alert">
          <strong>请先处理以下记录</strong>
          <ul>
            {plan.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <h3 ref={heading} tabIndex={-1}>
        逐笔变化
      </h3>
      <ol>
        {plan.changes.map(({ before, after, details }) => (
          <li key={before.id}>
            <strong>{details?.cup?.label ?? '饮水记录'}</strong>
            <span>
              修改前 {timeText(before)} · {before.amountMl} mL
            </span>
            <span>
              修改后 {timeText(after)} · {after.amountMl} mL
            </span>
          </li>
        ))}
      </ol>
      <h3>受影响日期</h3>
      <ul>
        {plan.days.map((d) => (
          <li key={d.date}>
            <strong>{d.date}</strong>
            <span>
              {d.before} → {d.after} mL（{d.after - d.before >= 0 ? '+' : ''}
              {d.after - d.before} mL）
            </span>
            <span>
              {d.goal === null
                ? '当日目标未知'
                : `目标 ${d.goal} mL · ${d.before >= d.goal ? '已达标' : '未达标'} → ${d.after >= d.goal ? '已达标' : '未达标'}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Props = {
  profile: Profile
  targets: TargetVersion[]
  snapshot?: SnapshotInfo
  onClose: () => void
  onSaved: (message: string) => void
}
export function BatchDialog({ profile, targets, snapshot, onClose, onSaved }: Props) {
  const [shift, setShift] = useState('-1'),
    [plan, setPlan] = useState<HistoryPreview>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function preview() {
    setError('')
    setBusy(true)
    try {
      const action = snapshot
        ? { kind: 'restore' as const, snapshotId: snapshot.id }
        : { kind: 'shift' as const, days: Number(shift), targets }
      setPlan(
        await ledger.previewHistory({
          id: crypto.randomUUID(),
          binding: await ledger.currentBinding(profile),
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
    if (!plan) return
    setBusy(true)
    setError('')
    try {
      await ledger.commitHistory(plan)
      onSaved(snapshot ? '已恢复这次日期纠错' : '已完成日期纠错，本机快照已保存')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={snapshot ? '恢复日期纠错' : '批量日期纠错'}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <p>
        {snapshot
          ? `从本机快照恢复 ${snapshot.count} 笔记录`
          : `已选 ${targets.length} 笔，保留每笔原时区和当地时刻。`}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!plan ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void preview()
          }}
        >
          {!snapshot && (
            <label>
              平移天数
              <input
                type="number"
                step="1"
                required
                value={shift}
                onChange={(e) => setShift(e.target.value)}
              />
              <small>负数往前移，正数往后移。</small>
            </label>
          )}
          <button className="primary" disabled={busy}>
            查看影响
          </button>
        </form>
      ) : (
        <>
          <ChangePreview plan={plan} />
          <div className="history-actions">
            <button
              onClick={() => {
                setPlan(undefined)
                setError('')
              }}
              disabled={busy}
            >
              返回调整
            </button>
            <button
              className="primary"
              disabled={busy || plan.problems.length > 0}
              onClick={() => void confirm()}
            >
              {snapshot ? '确认恢复' : '确认纠错'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
