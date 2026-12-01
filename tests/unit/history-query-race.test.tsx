import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ledger } from '../../src/app/services'
import type { HistoryCursor, SnapshotInfo } from '../../src/core/history'
import type { DrinkEntry, Profile } from '../../src/core/types'
import { HistorySearch } from '../../src/features/history/HistorySearch'

type Page = Awaited<ReturnType<typeof ledger.historyPage>>
const date = '2024-05-01'
const moreLabel = '继续加载此范围'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function row(index: number, amountMl = 1, day = date, profile: Profile = 'guest'): DrinkEntry {
  const at = Date.parse(day + 'T12:00:00Z') + index * 1000
  return {
    kind: 'entry',
    id: 'seed-' + String(index).padStart(4, '0'),
    profile,
    date: day,
    amountMl,
    source: 'manual',
    timeZone: 'UTC',
    occurredAt: at,
    updatedAt: at,
    version: 1,
    deleted: false,
  }
}

function cursor(entry: DrinkEntry): HistoryCursor {
  return { id: entry.id, date: entry.date }
}

function setup() {
  const listeners = new Set<() => void>()
  vi.spyOn(ledger, 'subscribe').mockImplementation((listener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  })
  const pages = vi.spyOn(ledger, 'historyPage')
  const snapshots = vi.spyOn(ledger, 'historySnapshots').mockResolvedValue([])
  const edit = vi.fn()
  const view = (profile: Profile = 'guest', day = date) => (
    <HistorySearch
      profile={profile}
      date={day}
      month={day.slice(0, 7)}
      setEditor={edit}
      setDeleteTarget={vi.fn()}
    />
  )
  return { pages, snapshots, edit, view, notify: () => listeners.forEach((listener) => listener()) }
}
afterEach(cleanup)

function summary() {
  return document.querySelector('.query-summary')?.textContent
}
async function loadMore() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: moreLabel }))
  })
}

it.each(['delete', 'edit'] as const)(
  'refresh owns the cursor when an old click arrives during a first-page %s',
  async (change) => {
    const { pages, snapshots, notify, edit, view } = setup()
    // The physical index still scans the tombstone. Even the refreshed cursor can have the same key.
    const all = Array.from({ length: change === 'delete' ? 400 : 600 }, (_, i) => row(i))
    const first = all.slice(0, 200),
      second = all.slice(200, 400),
      third = all.slice(400)
    const headCursor = cursor(first[199]),
      tailCursor = cursor(second[199])
    const updatedFirst =
      change === 'delete' ? first.slice(1) : [{ ...first[0], version: 2, amountMl: 7 }, ...first.slice(1)]
    let changed = false
    pages.mockImplementation(async (_p, _start, _end, after) => {
      if (!after)
        return {
          rows: changed ? updatedFirst : first,
          next: headCursor,
        }
      if (after.id === headCursor.id) return { rows: second, next: third.length ? tailCursor : undefined }
      if (after.id === tailCursor.id) return { rows: third }
      throw new Error('Unexpected cursor')
    })
    render(view())
    await screen.findByText(/匹配 200 笔 · 筛选小计 200 mL/)
    if (change === 'edit') await loadMore()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    const oldButton = screen.getByRole('button', { name: moreLabel })
    const snapshot = deferred<SnapshotInfo[]>()
    snapshots.mockReturnValueOnce(snapshot.promise)
    const requestsBefore = pages.mock.calls.length
    changed = true
    // The old DOM handler is still callable in the same event turn as the ledger notification.
    await act(async () => {
      notify()
      oldButton.click()
    })
    const requestsWhilePending = pages.mock.calls.length - requestsBefore
    await act(async () => {
      snapshot.resolve([])
    })
    for (let i = 0; i < 2 && screen.queryByRole('button', { name: moreLabel }); i++) await loadMore()
    const count = change === 'delete' ? 399 : 600,
      subtotal = change === 'delete' ? 399 : 606
    expect(summary()).toBe(date + ' · 完整范围 · 匹配 ' + count + ' 笔 · 筛选小计 ' + subtotal + ' mL')
    expect(requestsWhilePending).toBe(1) // refresh only, no request with the retired cursor
    expect(screen.queryByRole('button', { name: moreLabel })).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '批量日期纠错（0）' }).disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: /^编辑 .* 毫升记录$/ })[0])
    expect(edit.mock.lastCall?.[0].entity).toMatchObject(
      change === 'delete' ? { id: 'seed-0001', amountMl: 1 } : { id: 'seed-0000', amountMl: 7 },
    )
  },
)

it.each(['append first', 'refresh first'] as const)(
  'ignores a superseded append when replies arrive %s',
  async (order) => {
    const { pages, notify, view } = setup()
    const oldMore = deferred<Page>(),
      fresh = deferred<Page>(),
      freshMore = deferred<Page>()
    const sameCursor = cursor(row(1))
    pages
      .mockResolvedValueOnce({ rows: [row(1, 11)], next: sameCursor })
      .mockReturnValueOnce(oldMore.promise)
      .mockReturnValueOnce(fresh.promise)
      .mockReturnValueOnce(freshMore.promise)
    render(view())
    await screen.findByText(/匹配 1 笔 · 筛选小计 11 mL/)
    await loadMore()
    act(notify)
    const stale = () => oldMore.resolve({ rows: [row(2, 900)] })
    const update = () => fresh.resolve({ rows: [row(1, 21)], next: sameCursor })
    if (order === 'append first') {
      await act(async () => {
        stale()
      })
      expect(summary() ?? '').not.toContain('911 mL')
      await act(async () => {
        update()
      })
    } else {
      await act(async () => {
        update()
      })
    }
    expect(summary()).toBe(date + ' · 已加载部分 · 匹配 1 笔 · 筛选小计 21 mL')
    await loadMore()
    if (order === 'refresh first')
      await act(async () => {
        stale()
      })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: moreLabel }).disabled).toBe(true)
    await act(async () => {
      freshMore.resolve({ rows: [row(2, 22)] })
    })
    expect(summary()).toBe(date + ' · 完整范围 · 匹配 2 笔 · 筛选小计 43 mL')
    expect(pages).toHaveBeenCalledTimes(4)
  },
)

it.each(['date', 'profile'] as const)(
  'isolates late pages and clears selection on a %s switch',
  async (kind) => {
    const { pages, view } = setup()
    const stale = deferred<Page>()
    const nextDay = kind === 'date' ? '2024-05-02' : date,
      nextProfile = kind === 'profile' ? 'user:synthetic' : 'guest'
    pages
      .mockResolvedValueOnce({ rows: [row(0, 10)], next: cursor(row(0)) })
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ rows: [row(0, 73, nextDay, nextProfile)] })
    const component = render(view())
    await screen.findByText(/筛选小计 10 mL/)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '批量日期纠错（1）' }).disabled).toBe(false)
    await loadMore()
    component.rerender(view(nextProfile, nextDay))
    await screen.findByText(/筛选小计 73 mL/)
    await act(async () => {
      stale.resolve({ rows: [row(1, 500)] })
    })
    expect(pages.mock.lastCall).toEqual([nextProfile, nextDay, nextDay])
    expect(summary()).toBe(nextDay + ' · 完整范围 · 匹配 1 笔 · 筛选小计 73 mL')
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '批量日期纠错（0）' }).disabled).toBe(true)
  },
)

it('claims a displayed cursor once even when React has not painted the disabled button', async () => {
  const { pages, view } = setup(),
    pending = deferred<Page>(),
    after = cursor(row(0))
  pages.mockResolvedValueOnce({ rows: [row(0, 8)], next: after }).mockReturnValue(pending.promise)
  render(view())
  const button = await screen.findByRole('button', { name: moreLabel })
  act(() => {
    button.click()
    button.click()
  })
  expect(pages.mock.calls).toEqual([
    ['guest', date, date],
    ['guest', date, date, after],
  ])
  await act(async () => {
    pending.resolve({ rows: [row(1, 5)] })
  })
  expect(summary()).toBe(date + ' · 完整范围 · 匹配 2 笔 · 筛选小计 13 mL')
})

it('keeps the newer first page when an earlier refresh fails late', async () => {
  const { pages, snapshots, notify, view } = setup(),
    oldSnapshots = deferred<SnapshotInfo[]>()
  snapshots.mockReturnValueOnce(oldSnapshots.promise)
  pages.mockResolvedValueOnce({ rows: [row(0, 10)] }).mockResolvedValueOnce({ rows: [row(1, 42)] })
  render(view())
  await act(async () => {
    notify()
  })
  expect(summary()).toBe(date + ' · 完整范围 · 匹配 1 笔 · 筛选小计 42 mL')
  await act(async () => {
    oldSnapshots.reject(new Error('superseded query'))
  })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(summary()).toBe(date + ' · 完整范围 · 匹配 1 笔 · 筛选小计 42 mL')
})
