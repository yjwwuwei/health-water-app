import { useState, type RefObject } from 'react'
import { ledger as repo } from '../../app/services'
import type { Profile } from '../../core/types'
import type { ProfileBinding, RecordDrinkCommand } from '../../core/drink-contract'
import { createDrinkCommand } from '../../application/record-drink'
export function useRecording(
  profile: Profile,
  today: string,
  total: number,
  binding: RefObject<Promise<ProfileBinding> | null>,
  scope: RefObject<number>,
  setMessage: (message: string) => void,
) {
  const [unconfirmed, setUnconfirmed] = useState<RecordDrinkCommand[]>([])
  const [undo, setUndo] = useState<string>()
  async function makeCommand(amount: number, options: Parameters<typeof createDrinkCommand>[2] = {}) {
    const epoch = scope.current
    const session = await binding.current
    if (!session || session.ownerProfileId !== profile) throw new Error('资料已切换，请重试')
    const current = await repo.currentBinding(profile)
    if (scope.current !== epoch || current.profileGeneration !== session.profileGeneration)
      throw new Error('资料已切换，请重试')
    return createDrinkCommand(current, amount, options)
  }
  async function commitDrink(command: RecordDrinkCommand) {
    const epoch = scope.current
    const id = await repo.record(command)
    if (epoch !== scope.current || command.ownerProfileId !== profile) return
    setUndo(id)
    setMessage(`已记录 ${command.amountMl} ml`)
    try {
      const day = (await repo.days(profile, today, today))[0]
      if (
        day?.goalMl &&
        total < day.goalMl &&
        (day.evaluation ? day.evaluation.reached : day.totalMl >= day.goalMl) &&
        epoch === scope.current &&
        (await repo.claimCelebration(profile, today)) &&
        epoch === scope.current
      )
        setMessage(day.evaluation ? '已记录的计入量达到目标。' : '今天的目标完成了。按照自己的节奏就好。')
    } catch {
      /* The record already committed. Keep its confirmation and undo available. */
    }
  }
  async function add(amount: number, time?: number, source: 'manual' | 'pose' = 'manual') {
    await submit(await makeCommand(amount, { occurredAt: time, source }))
  }
  async function submit(command: RecordDrinkCommand) {
    const epoch = scope.current
    try {
      await commitDrink(command)
      setUnconfirmed((old) => old.filter((c) => c.commandId !== command.commandId))
    } catch (error) {
      if (epoch === scope.current)
        setUnconfirmed((old) => [...old.filter((c) => c.commandId !== command.commandId), command])
      throw error
    }
  }
  return { undo, setUndo, add, makeCommand, commitDrink, unconfirmed, submit, setUnconfirmed }
}
