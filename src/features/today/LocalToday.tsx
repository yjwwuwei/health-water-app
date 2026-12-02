import { evaluationLabel, planLabel, type GoalEvaluation, type TimelineItem } from '../../core/plans'
import {
  beverageNames,
  type CupTemplate,
  type EntryDetails,
  type RecordDrinkCommand,
} from '../../core/drink-contract'
import type { Entity } from '../../core/types'
import { CupShelf, type CupRecorder } from '../cups/CupShelf'
import { Drop } from '../../ui/Drop'

type Row = Entity & { details?: EntryDetails }
interface Props {
  evaluation?: GoalEvaluation
  next?: TimelineItem
  habits: React.ReactNode
  notice: React.ReactNode
  loaded: boolean
  total: number
  goal: number | null
  rows: Row[]
  cups: CupTemplate[]
  makeCommand: CupRecorder
  commit: (cmd: RecordDrinkCommand) => Promise<void>
  manage: () => void
  custom: () => void
  history: () => void
  settings: () => void
  control: () => void
  reminder: string
  pose?: () => void
}
export function LocalToday({
  evaluation,
  next,
  habits,
  notice,
  loaded,
  total,
  goal,
  rows,
  cups,
  makeCommand,
  commit,
  manage,
  custom,
  history,
  settings,
  reminder,
  control,
  pose,
}: Props) {
  const percent = goal === null ? null : Math.round((100 * (evaluation?.eligibleMl ?? total)) / goal)
  const white = rows.reduce(
    (sum, e) => sum + (e.kind === 'entry' && e.details?.beverage === 'water' ? e.amountMl : 0),
    0,
  )
  const timeline = [...rows].sort(
    (a, b) => (b.kind === 'entry' ? b.occurredAt : 0) - (a.kind === 'entry' ? a.occurredAt : 0),
  )
  return (
    <>
      <section className="daily-overview" aria-label="今天的饮水记录" aria-busy={!loaded}>
        <div className="daily-figures">
          <h2>已记录饮品总量</h2>
          <div className="water-total">
            <strong>{loaded ? total.toLocaleString() : '…'}</strong>
            <span>mL</span>
          </div>
          {loaded &&
            (evaluation && evaluation.mode !== 'record' && evaluation.scope !== 'v3-total' ? (
              <p>{evaluationLabel(evaluation)}</p>
            ) : goal === null ? (
              <>
                <p>仅记录</p>
                <button className="goal-link" onClick={settings}>
                  设置我的计划 →
                </button>
              </>
            ) : (
              <p>饮品总量目标 {goal.toLocaleString()} mL</p>
            ))}
          {loaded &&
            evaluation &&
            evaluation.unknownMl > 0 &&
            (evaluation.scope === 'v3-total' || evaluation.mode === 'record') && (
              <p className="caption">
                饮品未知 {evaluation.unknownMl} mL{evaluation.scope === 'v3-total' ? '（按旧口径计入）' : ''}
              </p>
            )}
          {loaded && next && (
            <p className="caption">
              下一项 {next.date} · {planLabel(next)}
            </p>
          )}
          {loaded && (
            <p className="white-water">
              {rows.some((e) => e.kind === 'legacy' || !e.details) ? '已标明的白水' : '其中白水'}{' '}
              {white.toLocaleString()} mL
            </p>
          )}
        </div>
        <div
          className="daily-ring"
          aria-hidden="true"
          style={{
            background:
              percent === null
                ? undefined
                : `conic-gradient(var(--ring-fill) ${Math.min(100, percent)}%, var(--ring-track) 0)`,
          }}
        >
          <div>
            <Drop small />
            {loaded && percent !== null && <b>{Math.min(100, percent)}%</b>}
          </div>
        </div>
      </section>
      <CupShelf {...{ cups, makeCommand, commit, manage, custom }} />
      {notice}
      {habits}
      <section className="card timeline" aria-labelledby="timeline-title">
        <div className="section-heading">
          <h2 id="timeline-title">今天的时间线</h2>
          <button className="text-button" onClick={history}>
            查看历史 →
          </button>
        </div>
        {!loaded ? (
          <p role="status">正在读取记录…</p>
        ) : !timeline.length ? (
          <p className="timeline-empty">从这一杯开始。想起之前喝过的，也可以补记。</p>
        ) : (
          <ol>
            {timeline.map((e) => (
              <li key={e.id}>
                <span className="time">
                  {e.kind === 'entry'
                    ? new Date(e.occurredAt).toLocaleTimeString('zh-CN', {
                        timeZone: e.timeZone,
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '旧汇总'}
                </span>
                <span className="timeline-dot" aria-hidden="true" />
                <div>
                  <strong>
                    {e.kind === 'entry' ? (e.details?.cup?.label ?? '手动记录') : '旧版每日汇总'}
                  </strong>
                  <small>
                    {e.kind === 'entry'
                      ? (e.details?.beverageSnapshot?.label ??
                        beverageNames[e.details?.beverage ?? 'legacy-unspecified'])
                      : '原 UTC 日期 · 无逐笔时间'}
                  </small>
                </div>
                <b>
                  {e.amountMl} <small>mL</small>
                </b>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="reminder-summary">
        <div>
          <h2>饮水提醒</h2>
          <p>{reminder}</p>
        </div>
        <button className="text-button" onClick={control}>
          状态与暂停 →
        </button>
      </section>
      {pose && (
        <button className="card feature-link" onClick={pose}>
          ✧ 趣味姿势打卡
        </button>
      )}
    </>
  )
}
