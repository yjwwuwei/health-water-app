import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ledger } from '../../src/app/services'
import { localDate, shiftDate } from '../../src/core/dates'
import { dailyRhythm, weekdays } from '../../src/core/reminder-rhythm'
import { DEFAULT_REMINDER } from '../../src/core/types'
import type { ReminderView } from '../../src/data/reminder-rhythm'
import { RhythmEditor } from '../../src/features/reminders/RhythmEditor'
import * as platform from '../../src/platform/reminders'

const initial = {
  ...DEFAULT_REMINDER,
  intervalMinutes: 60,
  rhythm: {
    ...dailyRhythm('09:00', '21:00'),
    quiet: [{ days: weekdays, start: '16:00', end: '17:00' }],
  },
}
const status = {
  enabled: false,
  permission: 'granted',
  runtimeGranted: true,
  pendingAlarm: false,
  nextAt: 0,
  config: initial,
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const group = (name: string) => within(screen.getByRole('group', { name }))
const confirm = () => screen.queryByRole('button', { name: '保存本机作息' })
const firstDay = () =>
  within(screen.getByRole('region', { name: '七天作息预览' })).getAllByRole('listitem')[0].textContent

function pending<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 7))
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      locks: { value: { request: (_name: string, work: () => Promise<unknown>) => work() } },
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function openEditor(native = false) {
  const date = localDate()
  const view: ReminderView = {
    binding: { ownerProfileId: 'guest', profileGeneration: 1 },
    saved: initial,
    date,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    facts: {
      scope: 'guest/1',
      revision: 1,
      hold: false,
      lastRecordAt: 0,
      days: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [shiftDate(date, i), 'open'])),
    },
  }
  const read = vi.spyOn(ledger, 'reminderView').mockResolvedValue(view)
  const nativeRead = vi.spyOn(platform, 'reminderStatus').mockResolvedValue(status)
  const write = vi.spyOn(ledger, 'saveRhythm').mockResolvedValue(undefined)
  const user = userEvent.setup()
  const component = render(<RhythmEditor key="guest" profile="guest" config={initial} native={native} />)
  await user.click(button('编辑作息与预览'))
  return { user, view, read, nativeRead, write, component }
}

// Include every draft control in the rendered preset, including all fourteen weekday checkboxes.
function editableDuringWait() {
  const controls = [
    ...['每天一致', '工作日与休息日', '夜班示例', '添加清醒区间', '添加静音区间'].map(button),
    ...['清醒 1', '静音 1'].flatMap((name) => {
      const window = group(name)
      return [
        ...window.getAllByRole('checkbox'),
        window.getByLabelText('开始'),
        window.getByLabelText('结束'),
        window.getByRole('button', { name: '移除' + name }),
      ]
    }),
    screen.getByLabelText('提醒间隔'),
  ]
  return controls.filter((control) => !control.matches(':disabled')).map((control) => control.outerHTML)
}
async function attemptEdits(user: ReturnType<typeof userEvent.setup>) {
  await user.click(button('夜班示例'))
  await user.type(group('清醒 1').getByLabelText('开始'), '{Home}{ArrowUp}')
  await user.click(group('清醒 1').getByLabelText('周日'))
  await user.selectOptions(screen.getByLabelText('提醒间隔'), '30')
  await user.click(button('添加静音区间'))
  await user.click(button('移除静音 1'))
}

it.each(['reminderView', 'reminderStatus'] as const)(
  'confirms the displayed 09:00 schedule after edits attempted while %s is pending',
  async (source) => {
    const { user, view, read, nativeRead, write } = await openEditor(source === 'reminderStatus')
    const gate = pending<void>()
    if (source === 'reminderView') read.mockReturnValueOnce(gate.promise.then(() => view))
    else nativeRead.mockReturnValueOnce(gate.promise.then(() => status))
    await user.click(button('预览未来 7 天'))
    if (source === 'reminderStatus') expect(nativeRead).toHaveBeenCalledTimes(1)
    else expect(read).toHaveBeenCalledTimes(2)
    const editable = editableDuringWait()
    await attemptEdits(user)
    expect(confirm()).toBeNull()
    await act(async () => {
      gate.resolve()
    })
    expect(firstDay()).toContain('09:00、10:00、11:00、12:00')
    await user.click(button('保存本机作息'))
    expect(write).toHaveBeenCalledTimes(1)
    const [, , rhythm, interval] = write.mock.calls[0]
    expect({ start: rhythm.awake[0].start, interval }).toEqual({ start: '09:00', interval: 60 })
    expect(rhythm).toEqual(initial.rhythm)
    expect(editable).toEqual([])
  },
)

it('discards a late result when an edit was accepted before the busy state painted', async () => {
  const { user, view, read, write } = await openEditor()
  const gate = pending<ReminderView>()
  read.mockReturnValueOnce(gate.promise)
  const interval = screen.getByLabelText<HTMLSelectElement>('提醒间隔')
  act(() => {
    button('预览未来 7 天').click()
    expect(interval.matches(':disabled')).toBe(false)
    fireEvent.change(interval, { target: { value: '30' } })
  })
  await act(async () => {
    gate.resolve(view)
  })
  expect(interval.value).toBe('30')
  expect(confirm()).toBeNull()
  expect(write).not.toHaveBeenCalled()
  await user.click(button('预览未来 7 天'))
  expect(firstDay()).toContain('09:00、09:30、10:00、10:30')
})

it('keeps the confirmed draft intact while its save is pending', async () => {
  const { user, write } = await openEditor()
  const gate = pending<void>()
  write.mockReturnValueOnce(gate.promise)
  await user.click(button('预览未来 7 天'))
  const intervalField = screen.getByLabelText<HTMLSelectElement>('提醒间隔')
  act(() => {
    button('保存本机作息').click()
    expect(intervalField.matches(':disabled')).toBe(false)
    fireEvent.change(intervalField, { target: { value: '120' } })
  })
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1))
  const editable = editableDuringWait()
  await attemptEdits(user)
  const start = group('清醒 1').getByLabelText<HTMLInputElement>('开始').value
  const interval = intervalField.value
  await act(async () => {
    gate.resolve()
  })
  expect(screen.getByRole('status').textContent).toContain('作息已保存')
  expect({ start, interval }).toEqual({ start: '09:00', interval: '60' })
  expect(write.mock.calls[0].slice(2, 4)).toEqual([initial.rhythm, 60])
  expect(editable).toEqual([])
})

it('invalidates a completed preview on edits, cancels without writing, and saves the newly previewed windows', async () => {
  const { user, write } = await openEditor()
  const inspect = () => user.click(button('预览未来 7 天'))
  await inspect()
  await user.click(button('取消编辑'))
  expect(write).not.toHaveBeenCalled()
  await user.click(button('编辑作息与预览'))
  expect(confirm()).toBeNull()
  await inspect()
  fireEvent.change(group('清醒 1').getByLabelText('开始'), { target: { value: '10:15' } })
  expect(confirm()).toBeNull()
  await inspect()
  await user.selectOptions(screen.getByLabelText('提醒间隔'), '30')
  expect(confirm()).toBeNull()
  await inspect()
  fireEvent.change(group('静音 1').getByLabelText('开始'), { target: { value: '10:45' } })
  expect(confirm()).toBeNull()
  fireEvent.change(group('静音 1').getByLabelText('结束'), { target: { value: '11:45' } })
  await inspect()
  expect(firstDay()).toContain('10:15、11:45、12:15、12:45')
  await user.click(button('保存本机作息'))
  expect(write).toHaveBeenCalledTimes(1)
  expect(write.mock.calls[0].slice(2, 4)).toEqual([
    { ...dailyRhythm('10:15', '21:00'), quiet: [{ days: weekdays, start: '10:45', end: '11:45' }] },
    30,
  ])
})

it('discards the late preview of a closed profile editor', async () => {
  const { user, view, read, nativeRead, write, component } = await openEditor(true)
  const gate = pending<typeof status>()
  nativeRead.mockReturnValueOnce(gate.promise)
  await user.click(button('预览未来 7 天'))
  // App keys the editor by profile, so switching closes the guest dialog.
  component.rerender(<RhythmEditor key="user:other" profile="user:other" config={initial} native />)
  expect(screen.queryByRole('dialog')).toBeNull()
  read.mockResolvedValueOnce({
    ...view,
    binding: { ownerProfileId: 'user:other', profileGeneration: 2 },
    facts: { ...view.facts, scope: 'user:other/2' },
  })
  await user.click(button('编辑作息与预览'))
  await act(async () => {
    gate.resolve(status)
  })
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(confirm()).toBeNull()
  expect(write).not.toHaveBeenCalled()
})
