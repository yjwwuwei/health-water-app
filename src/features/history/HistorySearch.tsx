import { useEffect, useMemo, useRef, useState } from 'react'
import { ledger } from '../../app/services'
import { monthRange } from '../../core/dates'
import { beverageNames } from '../../core/drink-contract'
import { errorMessage } from '../../core/error'
import {
  filterHistory,
  selectionLimit,
  sourceNames,
  type HistoryCursor,
  type HistoryFilters,
  type HistoryRow,
  type SnapshotInfo,
  type TargetVersion,
} from '../../core/history'
import type { DrinkEntry, Profile } from '../../core/types'
import { BatchDialog } from './HistoryChanges'
import { RecordList, type RowActions } from './RecordList'

type Props = RowActions & { profile: Profile; date: string; month: string }
const initial: HistoryFilters = { beverage: '', source: '', text: '' }
export function HistorySearch({ profile, date, month, ...actions }: Props) {
  const [scope, setScope] = useState<'day' | 'month'>('day')
  const [filters, setFilters] = useState(initial)
  const [start, end] = scope === 'month' ? monthRange(month + '-01') : [date, date]
  return (
    <div className="history-search">
      <label>
        查询范围
        <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          <option value="day">选中日期</option>
          <option value="month">当前月</option>
        </select>
      </label>
      <HistoryResults
        key={JSON.stringify([profile, date, start, end, scope])}
        {...actions}
        filters={filters}
        setFilters={setFilters}
        profile={profile}
        start={start}
        end={end}
        monthly={scope === 'month'}
      />
    </div>
  )
}
type Data = {
  generation: number
  rows: HistoryRow[]
  next?: HistoryCursor
  error: string
  ready: boolean
  snapshots: SnapshotInfo[]
}
const emptyPage: Data = { generation: 0, rows: [], error: '', ready: false, snapshots: [] }
function HistoryResults({
  profile,
  start,
  end,
  monthly,
  filters,
  setFilters,
  ...actions
}: RowActions & {
  profile: Profile
  start: string
  end: string
  monthly: boolean
  filters: HistoryFilters
  setFilters: (f: HistoryFilters) => void
}) {
  const [data, setData] = useState<Data>(emptyPage)
  const [visible, setVisible] = useState(50),
    [selection, setSelection] = useState(new Map<string, number>())
  const [notice, setNotice] = useState(''),
    [loadingMore, setLoadingMore] = useState(false),
    [retry, setRetry] = useState(0)
  const [dialog, setDialog] = useState<{ targets: TargetVersion[]; snapshot?: SnapshotInfo }>()
  // This component is keyed by profile and range. A ledger refresh starts a new generation within it.
  const activeQuery = useRef<{ generation: number; next?: HistoryCursor }>({ generation: 0 })
  useEffect(() => {
    const query = activeQuery.current
    function refresh() {
      const generation = ++query.generation
      query.next = undefined
      setData(emptyPage)
      void Promise.all([ledger.historyPage(profile, start, end), ledger.historySnapshots(profile)])
        .then(([page, snapshots]) => {
          if (generation === query.generation) {
            query.next = page.next
            setData({ ...page, generation, ready: true, error: '', snapshots })
            setLoadingMore(false)
          }
        })
        .catch((e) => {
          if (generation === query.generation) {
            setData({ ...emptyPage, generation, error: errorMessage(e) })
            setLoadingMore(false)
          }
        })
    }
    const unsubscribe = ledger.subscribe(() => {
      refresh()
      setSelection(new Map())
      setNotice('账本已更新，已清空勾选。')
    })
    refresh()
    return () => {
      query.generation++
      query.next = undefined
      unsubscribe()
    }
  }, [profile, start, end, retry])
  async function more() {
    const query = activeQuery.current
    const { next, generation } = data
    if (!next || generation !== query.generation || next !== query.next) return
    // Claim the displayed cursor before React can deliver a second click on the same button.
    query.next = undefined
    setLoadingMore(true)
    try {
      const page = await ledger.historyPage(profile, start, end, next)
      if (generation === query.generation) {
        query.next = page.next
        setData({ ...data, rows: [...data.rows, ...page.rows], next: page.next })
      }
    } catch (e) {
      if (generation === query.generation) setData({ ...data, error: errorMessage(e) })
    } finally {
      if (generation === query.generation) setLoadingMore(false)
    }
  }
  const matches = useMemo(
    () =>
      filterHistory(data.rows, filters).sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (a.kind === 'entry' ? a.occurredAt : 0) - (b.kind === 'entry' ? b.occurredAt : 0),
      ),
    [data.rows, filters],
  )
  const subtotal = useMemo(() => matches.reduce((sum, row) => sum + row.amountMl, 0), [matches])
  function change(next: HistoryFilters) {
    if (selection.size) setNotice('筛选条件已变化，勾选已清空')
    setFilters(next)
    setVisible(50)
    setSelection(new Map())
  }
  function select(e: DrinkEntry) {
    const next = new Map(selection)
    if (next.has(e.id)) next.delete(e.id)
    else if (next.size >= selectionLimit) {
      setNotice('一次最多选择 100 笔，请先取消一笔')
      return
    } else next.set(e.id, e.version)
    setSelection(next)
    setNotice('')
  }
  return (
    <>
      <div data-update-draft={selection.size > 0} className="history-filters">
        <label>
          筛选饮品
          <select
            value={filters.beverage}
            onChange={(e) => change({ ...filters, beverage: e.target.value as HistoryFilters['beverage'] })}
          >
            <option value="">所有饮品</option>
            {Object.entries(beverageNames).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          筛选来源
          <select
            value={filters.source}
            onChange={(e) => change({ ...filters, source: e.target.value as HistoryFilters['source'] })}
          >
            <option value="">所有来源</option>
            {Object.entries(sourceNames).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          搜索历史名称
          <input
            type="search"
            placeholder="杯名或饮品名"
            value={filters.text}
            onChange={(e) => change({ ...filters, text: e.target.value })}
          />
        </label>
        <button onClick={() => change(initial)}>重置筛选</button>
      </div>
      {data.error && (
        <p className="error" role="alert">
          历史加载失败：{data.error} <button onClick={() => setRetry((n) => n + 1)}>重试查询</button>
        </p>
      )}
      {!data.ready && !data.error && <p role="status">正在读取历史…</p>}
      {data.ready && !data.error && (
        <>
          <p className="query-summary" role="status">
            {monthly ? start + ' 至 ' + end : start} · {data.next ? '已加载部分' : '完整范围'} · 匹配{' '}
            {matches.length} 笔 · 筛选小计 {subtotal} mL
          </p>
          {!matches.length && (
            <p>
              {!data.next && !data.rows.length
                ? monthly
                  ? '这个月还没有记录'
                  : '这一天还没有记录'
                : data.next
                  ? '已加载记录中没有匹配项'
                  : '没有匹配项'}
            </p>
          )}
          <RecordList
            entries={matches.slice(0, visible)}
            {...actions}
            selected={selection}
            onSelect={select}
            showDate={monthly}
          />
          {matches.length > visible && (
            <button onClick={() => setVisible((n) => n + 50)}>显示更多匹配记录</button>
          )}
          {data.next && (
            <button onClick={() => void more()} disabled={loadingMore}>
              继续加载此范围
            </button>
          )}
        </>
      )}
      <div className="history-actions">
        <button
          disabled={!selection.size || Boolean(data.error)}
          onClick={() => setDialog({ targets: [...selection].map(([id, version]) => ({ id, version })) })}
        >
          批量日期纠错（{selection.size}）
        </button>
        {selection.size > 0 && (
          <button
            onClick={() => {
              setSelection(new Map())
              setNotice('勾选已清空')
            }}
          >
            清空勾选
          </button>
        )}
      </div>
      <p className="caption" role="status">
        {notice || `当前已选 ${selection.size} 笔。切换资料、日期或筛选后会清空勾选。`}
      </p>
      {data.snapshots.length > 0 && (
        <details className="history-snapshots">
          <summary>本机纠错快照（{data.snapshots.length}）</summary>
          <p>用于恢复本次批量修改。快照与账本存放在同一设备。</p>
          <ul>
            {data.snapshots.map((s) => (
              <li key={s.id}>
                <span>
                  {new Date(s.createdAt).toLocaleString('zh-CN')} · {s.count} 笔 · {s.shift > 0 ? '+' : ''}
                  {s.shift} 天
                </span>
                {s.restored ? (
                  '已恢复'
                ) : (
                  <button onClick={() => setDialog({ targets: [], snapshot: s })}>预览恢复</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {dialog && (
        <BatchDialog
          profile={profile}
          {...dialog}
          onClose={() => setDialog(undefined)}
          onSaved={(msg) => {
            setDialog(undefined)
            setSelection(new Map())
            setNotice(msg)
          }}
        />
      )}
    </>
  )
}
