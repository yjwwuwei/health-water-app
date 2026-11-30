import { dateRange, monthRange, shiftDate } from '../../core/dates'
import type { DaySummary, Entity } from '../../core/types'
import { Drop } from '../../ui/Drop'
import { beverageNames, type EntryDetails } from '../../core/drink-contract'
import { inputTime, type Editor } from '../record/editor'
interface Props {
  month: string
  today: string
  selectedDate: string
  days: DaySummary[]
  entries: (Entity & { details?: EntryDetails })[]
  setMonth: (month: string) => void
  setSelectedDate: (date: string) => void
  setEditor: (editor: Editor) => void
  setDeleteTarget: (entity: Entity) => void
}
export function History({
  month,
  today,
  selectedDate,
  days,
  entries,
  setMonth,
  setSelectedDate,
  setEditor,
  setDeleteTarget,
}: Props) {
  const selected = days.find((d) => d.date === selectedDate)
  const completedDays = days.filter((d) => d.goalMl && d.totalMl >= d.goalMl && d.entryCount > 0).length
  return (
    <>
      <section className="card">
        <div className="section-heading">
          <button
            aria-label="上个月"
            onClick={() => {
              const d = shiftDate(`${month}-01`, -1)
              setMonth(d.slice(0, 7))
              setSelectedDate(d)
            }}
          >
            ‹
          </button>
          <h2>{month.replace('-', ' 年 ')} 月</h2>
          <button
            aria-label="下个月"
            disabled={month >= today.slice(0, 7)}
            onClick={() => {
              const d = shiftDate(monthRange(`${month}-01`)[1], 1)
              setMonth(d.slice(0, 7))
              setSelectedDate(d)
            }}
          >
            ›
          </button>
        </div>
        <p className="muted">
          已记录 {days.filter((d) => d.totalMl > 0).length} 天 · 达标 {completedDays} 天
        </p>
        <div className="calendar-labels">
          {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="calendar">
          {Array.from({ length: (new Date(`${month}-01T12:00:00`).getDay() + 6) % 7 }, (_, i) => (
            <span key={`blank${i}`} />
          ))}
          {dateRange(...monthRange(`${month}-01`)).map((date) => {
            const day = days.find((d) => d.date === date)
            return (
              <button
                key={date}
                disabled={date > today}
                className={`${selectedDate === date ? 'selected' : ''} ${day?.totalMl ? 'has-record' : ''}`}
                aria-label={`${date}，${day?.totalMl ?? 0} 毫升`}
                aria-pressed={selectedDate === date}
                onClick={() => setSelectedDate(date)}
              >
                <span>{Number(date.slice(-2))}</span>
                <small>{day?.totalMl ? day.totalMl : '·'}</small>
              </button>
            )
          })}
        </div>
      </section>
      <section className="card">
        <div className="section-heading">
          <div>
            <h2>{selectedDate} 的记录</h2>
            <p className="caption">
              合计 {selected?.totalMl ?? 0} ml ·{' '}
              {selected?.goalMl ? `当日目标 ${selected.goalMl} ml` : '当日目标未知'}
            </p>
          </div>
          <button
            onClick={() =>
              setEditor({
                amount: '',
                time: selectedDate === today ? inputTime() : `${selectedDate}T12:00`,
                source: 'manual',
              })
            }
          >
            ＋ 补记
          </button>
        </div>
        {!entries.length && (
          <div className="empty-state">
            <Drop small />
            <p>这一天还没有记录</p>
            <span>想起喝过的一杯水？可以补记下来。</span>
          </div>
        )}
        <ul className="record-list">
          {[...entries]
            .sort((a, b) => (a.kind === 'entry' ? a.occurredAt : 0) - (b.kind === 'entry' ? b.occurredAt : 0))
            .map((e) => (
              <li key={e.id}>
                <span className="record-dot" />
                <div className="record-detail">
                  <strong>{e.amountMl} ml</strong>
                  <span>
                    {__VNEXT_ENABLED__ && e.kind === 'entry' && (
                      <>
                        {e.details?.cup?.label ? e.details.cup.label + ' · ' : ''}
                        {e.details?.beverageSnapshot?.label ??
                          beverageNames[e.details?.beverage ?? 'legacy-unspecified']}{' '}
                        ·{' '}
                      </>
                    )}
                    {e.kind === 'entry'
                      ? `${new Date(e.occurredAt).toLocaleTimeString('zh-CN', { timeZone: e.timeZone, hour: '2-digit', minute: '2-digit' })} · ${e.source === 'pose' ? '趣味打卡' : '手动记录'}`
                      : '旧版汇总 · 原 UTC 日期，无逐笔时间'}
                  </span>
                </div>
                <button
                  aria-label={`编辑 ${e.amountMl} 毫升记录`}
                  onClick={() =>
                    setEditor({
                      entity: e,
                      amount: String(e.amountMl),
                      time: e.kind === 'entry' ? inputTime(e.occurredAt, e.timeZone) : `${e.date}T12:00`,
                      timeZone: e.kind === 'entry' ? e.timeZone : undefined,
                      originalTime: e.kind === 'entry' ? inputTime(e.occurredAt, e.timeZone) : undefined,
                      source: 'manual',
                    })
                  }
                >
                  编辑
                </button>
                <button
                  className="danger text-button"
                  aria-label={`删除 ${e.amountMl} 毫升记录`}
                  onClick={() => setDeleteTarget(e)}
                >
                  删除
                </button>
              </li>
            ))}
        </ul>
      </section>
    </>
  )
}
