import { evaluationLabel, type GoalEvaluation } from '../../core/plans'
import { dateRange, monthRange, shiftDate, validDate } from '../../core/dates'
import type { DaySummary, Entity, Profile } from '../../core/types'
import { Drop } from '../../ui/Drop'
import type { EntryDetails } from '../../core/drink-contract'
import { inputTime, type Editor } from '../record/editor'
import { RecordList } from './RecordList'
import { HistorySearch } from './HistorySearch'
interface Props {
  evaluation?: GoalEvaluation
  profile: Profile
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
  evaluation,
  profile,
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
  const completedDays = days.filter(
    (d) => d.entryCount > 0 && (d.evaluation ? d.evaluation.reached : d.goalMl && d.totalMl >= d.goalMl),
  ).length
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
        {__VNEXT_ENABLED__ && (
          <label>
            查看日期
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(e) => {
                const date = e.currentTarget.value
                if (validDate(date) && date <= today) {
                  setSelectedDate(date)
                  setMonth(date.slice(0, 7))
                }
              }}
            />
          </label>
        )}
        <p className="muted">
          {__VNEXT_ENABLED__ && (
            <button
              className="text-button"
              onClick={() => {
                setMonth(today.slice(0, 7))
                setSelectedDate(today)
              }}
            >
              回到今天
            </button>
          )}{' '}
          已记录 {days.filter((d) => d.totalMl > 0).length} 天 ·{' '}
          {__VNEXT_ENABLED__ ? '已记录的计入量达到目标' : '达标'} {completedDays} 天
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
              {evaluation
                ? evaluationLabel(evaluation)
                : selected?.goalMl
                  ? `当日目标 ${selected.goalMl} ml`
                  : '当日目标未知'}
            </p>
          </div>
          <button
            disabled={selectedDate > today}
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
        {!__VNEXT_ENABLED__ && !entries.length && (
          <div className="empty-state">
            <Drop small />
            <p>这一天还没有记录</p>
            <span>想起喝过的一杯水？可以补记下来。</span>
          </div>
        )}
        {__VNEXT_ENABLED__ ? (
          <HistorySearch
            profile={profile}
            date={selectedDate}
            month={month}
            setEditor={setEditor}
            setDeleteTarget={setDeleteTarget}
          />
        ) : (
          <RecordList
            entries={entries.filter((e) => e.kind !== 'goal')}
            setEditor={setEditor}
            setDeleteTarget={setDeleteTarget}
          />
        )}
      </section>
    </>
  )
}
