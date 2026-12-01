import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { Onboarding } from '../../src/features/onboarding/Onboarding'
import { useReminders } from '../../src/features/reminders/useReminders'
import { ledger } from '../../src/app/services'
import { DEFAULT_REMINDER } from '../../src/core/types'
import { localDate } from '../../src/core/dates'
import * as native from '../../src/platform/reminders'

vi.mock('../../src/app/services', async () => {
  const { Repository } = await import('../../src/data/repository')
  return { ledger: new Repository('component-habits-' + crypto.randomUUID(), true) }
})
vi.mock('../../src/app/capabilities', () => ({
  capabilities: () => ({ localEdition: true, reminders: true }),
}))
vi.mock('../../src/platform/reminders', () => ({
  reminderStatus: vi.fn(),
  requestNotifications: vi.fn(),
  configureReminders: vi.fn(),
}))
function Harness() {
  const plan = useReminders(true, DEFAULT_REMINDER, 'guest', null, 0, localDate(), 0)
  return (
    <Onboarding
      location="settings"
      backup={() => {}}
      goalSettings={() => {}}
      native
      nativeOnly={plan.nativeOnly}
      enable={(view, id, active) =>
        plan.updateReminders({ ...view.reminders, enabled: true }, { view, id, active })
      }
    />
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('uses zero permission calls to browse, skip or close, and discards a late grant after exiting the actual guide', async () => {
  const user = userEvent.setup()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (_name: string, work: () => Promise<unknown>) => work() },
  })
  let granted = false
  vi.mocked(native.reminderStatus).mockImplementation(async () => ({
    runtimeGranted: granted,
    pendingAlarm: false,
    permission: granted ? 'granted' : 'denied',
    enabled: false,
    nextAt: 0,
    config: DEFAULT_REMINDER,
  }))
  let permit!: () => void
  vi.mocked(native.requestNotifications).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        permit = () => {
          granted = true
          resolve()
        }
      }),
  )
  await ledger.initialize()
  await ledger.bindProfile('guest')
  render(<Harness />)
  const review = await screen.findByRole('button', { name: '重新查看入门设置' })
  await user.click(review)
  await user.selectOptions(screen.getByLabelText('常用杯选择'), 'cup:daily-mug')
  await user.click(screen.getByRole('button', { name: '暂时退出' }))
  await user.click(review)
  await user.click(screen.getByRole('button', { name: '跳过选杯' }))
  await user.click(await screen.findByRole('button', { name: '跳过目标' }))
  await user.click(await screen.findByRole('button', { name: '完成入门设置' }))
  expect(native.requestNotifications).not.toHaveBeenCalled()
  expect(native.configureReminders).not.toHaveBeenCalled()
  await user.click(review)
  await user.click(screen.getByRole('button', { name: '跳过选杯' }))
  await user.click(await screen.findByRole('button', { name: '跳过目标' }))
  await user.click(await screen.findByRole('button', { name: '开启提醒' }))
  await waitFor(() => expect(native.requestNotifications).toHaveBeenCalledTimes(1))
  await user.click(screen.getByRole('button', { name: '暂时退出' }))
  await act(async () => {
    permit()
    await new Promise((r) => setTimeout(r, 10))
  })
  expect(native.configureReminders).not.toHaveBeenCalled()
  expect(await ledger.setting('reminders', null)).toBeNull()
  expect((await ledger.onboarding(await ledger.currentBinding('guest'))).step).toBe('reminder')
  expect(screen.queryByRole('dialog')).toBeNull()
})
