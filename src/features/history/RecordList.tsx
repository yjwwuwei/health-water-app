import type { DrinkEntry, Entity } from '../../core/types'
import { beverageNames } from '../../core/drink-contract'
import { historySource, sourceNames, type HistoryRow } from '../../core/history'
import { inputTime, type Editor } from '../record/editor'

export interface RowActions {
  setEditor: (editor: Editor) => void
  setDeleteTarget: (entity: Entity) => void
}
export function RecordList({
  entries,
  setEditor,
  setDeleteTarget,
  selected,
  onSelect,
  showDate,
}: RowActions & {
  entries: HistoryRow[]
  selected?: Map<string, number>
  onSelect?: (e: DrinkEntry) => void
  showDate?: boolean
}) {
  return (
    <ul className="record-list">
      {[...entries]
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            (a.kind === 'entry' ? a.occurredAt : 0) - (b.kind === 'entry' ? b.occurredAt : 0),
        )
        .map((e) => (
          <li key={e.id}>
            {onSelect && e.kind === 'entry' ? (
              <label className="history-check-target">
                <input
                  className="history-check"
                  type="checkbox"
                  aria-label={`勾选 ${e.date} ${e.amountMl} 毫升记录`}
                  checked={selected?.has(e.id) ?? false}
                  onChange={() => onSelect(e)}
                />
              </label>
            ) : (
              <span className="record-dot" />
            )}
            <div className="record-detail">
              <strong>{e.amountMl} ml</strong>
              {showDate && <small>{e.date}</small>}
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
                  ? `${new Date(e.occurredAt).toLocaleTimeString('zh-CN', { timeZone: e.timeZone, hour: '2-digit', minute: '2-digit' })} · ${sourceNames[historySource(e)]}`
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
  )
}
