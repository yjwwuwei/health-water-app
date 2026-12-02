import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ControlCenter } from '../../src/features/reminders/ControlCenter'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { emptyHistory } from '../../src/core/reminder-rhythm'
import { ledger } from '../../src/app/services'
import {
  reminderPlugin,
  reminderStatus,
  requestNotifications,
  type NativeReminderStatus,
} from '../../src/platform/reminders'

vi.mock('../../src/platform/reminders', () => ({
  nativeAndroid: true,
  configureReminders: vi.fn(),
  reminderStatus: vi.fn(),
  requestNotifications: vi.fn(),
  reminderPlugin: {
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
    testNotification: vi.fn(),
    openSettings: vi.fn(),
  },
}))
const view = {
  binding: { ownerProfileId: 'guest' as const, profileGeneration: 1 },
  date: '2026-12-02',
  zone: 'UTC',
  saved: DEFAULT_REMINDER,
  facts: { scope: 'local/guest/1', revision: 1, days: {}, hold: false, lastRecordAt: 0 },
}
const state: NativeReminderStatus = {
  runtimeGranted: false,
  enabled: false,
  pendingAlarm: false,
  permission: 'denied',
  nextAt: 0,
  scope: view.facts.scope,
  generation: 3,
  control: { revision: 0, kind: '', zone: '', event: '' },
  fresh: true,
  history: emptyHistory,
  config: DEFAULT_REMINDER,
  diagnostics: {
    checkedAt: 1,
    runtime: 'ungranted',
    appSwitch: 'blocked',
    channel: 'missing',
    ordinary: 'absent',
    test: 'absent',
  },
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, { locks: { value: { request: (_: string, job: () => unknown) => job() } } }),
  )
  vi.spyOn(ledger, 'reminderView').mockResolvedValue(view)
  vi.spyOn(ledger, 'subscribe').mockReturnValue(() => {})
  vi.mocked(reminderStatus).mockResolvedValue(state)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
it('reads independent switches without requesting, returns from settings and distinguishes submit from visibility', async () => {
  render(<ControlCenter profile="guest" native close={() => {}} />)
  expect(await screen.findByText('尚未授权')).toBeTruthy()
  expect(screen.getByText('渠道尚未创建')).toBeTruthy()
  expect(requestNotifications).not.toHaveBeenCalled()
  expect(reminderPlugin.testNotification).not.toHaveBeenCalled()
  vi.mocked(requestNotifications).mockRejectedValueOnce(new Error('通知权限未开启'))
  fireEvent.click(screen.getByText('申请通知权限'))
  await screen.findByText('通知权限未开启')
  expect(requestNotifications).toHaveBeenCalledTimes(1)
  vi.mocked(reminderStatus).mockResolvedValue({
    ...state,
    diagnostics: { ...state.diagnostics!, runtime: 'granted', appSwitch: 'enabled', channel: 'blocked' },
  })
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
  await screen.findByText('已授权')
  fireEvent.click(screen.getByText('提醒渠道设置'))
  await waitFor(() => expect(reminderPlugin.openSettings).toHaveBeenCalledWith({ target: 'channel' }))
  vi.mocked(reminderStatus).mockResolvedValue({
    ...state,
    diagnostics: { ...state.diagnostics!, channel: 'enabled', test: 'unknown' },
  })
  vi.mocked(reminderPlugin.testNotification).mockResolvedValue({ receipt: 'submitted' })
  fireEvent.click(screen.getByText('发送测试通知'))
  await screen.findByText('测试通知已提交系统')
  expect(screen.getByText(/测试通知回读/).textContent).toContain('未知')
  expect(screen.getByText('我看到了')).toBeTruthy()
})
it('does not apply an authorization completion after exit or write to a new profile', async () => {
  let finish!: () => void
  vi.mocked(requestNotifications).mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        finish = r
      }),
  )
  const component = render(<ControlCenter profile="guest" native close={() => {}} />)
  fireEvent.click(await screen.findByText('申请通知权限'))
  await waitFor(() => expect(finish).toBeDefined())
  component.unmount()
  vi.mocked(ledger.reminderView).mockRejectedValue(new Error('资料已切换'))
  await act(async () => finish())
  expect(reminderPlugin.testNotification).not.toHaveBeenCalled()
})

it('labels an Android installation with an unavailable bridge and keeps native controls unavailable', async () => {
  render(<ControlCenter profile="guest" native={false} close={() => {}} />)
  await screen.findByText('Android 安装版 · 提醒接口不可用')
  expect(screen.getByText('原生摘要未知')).toBeTruthy()
  expect(screen.queryByText('发送测试通知')).toBeNull()
  expect(screen.queryByText('确认控制')).toBeNull()
  expect(reminderStatus).not.toHaveBeenCalled()
})
