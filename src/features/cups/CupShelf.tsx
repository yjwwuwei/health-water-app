import { useState } from 'react'
import { beverageNames, type CupTemplate, type RecordDrinkCommand } from '../../core/drink-contract'
import { portionMl } from '../../core/cups'
import { errorMessage } from '../../core/error'

export type CupRecorder = (cup: CupTemplate, amount: number) => Promise<RecordDrinkCommand>
interface Props {
  cups: CupTemplate[]
  makeCommand: CupRecorder
  commit: (command: RecordDrinkCommand) => Promise<void>
  manage: () => void
  custom: () => void
}
export function CupIcon({ icon }: { icon: CupTemplate['icon'] }) {
  return (
    <svg
      className="cup-icon"
      viewBox="0 0 44 44"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icon === 'bottle' ? (
        <>
          <path d="M18 4h8v6l5 7v19a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V17l5-7z" />
          <path d="M18 9h8M14 23h16v9H14z" />
        </>
      ) : icon === 'mug' ? (
        <>
          <path d="M7 13h23v17a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6zM30 16h3a5 5 0 0 1 0 10h-3" />
          <path d="M12 29h13M11 9h15" opacity=".6" />
        </>
      ) : (
        <>
          <path d="M9 8h26l-4 28H13z" />
          <path d="M12 22q5-3 10 0t10 0M16 30h12" />
        </>
      )}
    </svg>
  )
}
export function CupShelf({ cups, makeCommand, commit, manage, custom }: Props) {
  const [divisor, setDivisor] = useState(1),
    [pending, setPending] = useState(0)
  const [failed, setFailed] = useState<{ command: RecordDrinkCommand; message: string }[]>([])
  const [error, setError] = useState('')
  const visible = cups.filter((c) => c.favorite && c.archivedAt === null)
  async function submit(command: RecordDrinkCommand) {
    setPending((n) => n + 1)
    try {
      await commit(command)
      setFailed((old) => old.filter((x) => x.command.commandId !== command.commandId))
    } catch (e) {
      setFailed((old) => [
        ...old.filter((x) => x.command.commandId !== command.commandId),
        { command, message: errorMessage(e) },
      ])
    } finally {
      setPending((n) => n - 1)
    }
  }
  async function choose(cup: CupTemplate) {
    setError('')
    try {
      const command = await makeCommand(cup, portionMl(cup.capacityMl, divisor))
      await submit(command)
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <section className="card shelf" aria-labelledby="shelf-heading">
      <div className="section-heading">
        <h2 id="shelf-heading" tabIndex={-1}>常用杯</h2>
        <button className="text-button" onClick={manage}>
          管理杯子
        </button>
      </div>
      <div className="portion" role="group" aria-label="本次杯量">
        {[
          [1, '整杯'],
          [2, '半杯'],
          [4, '四分之一杯'],
        ].map(([d, label]) => (
          <button key={d} aria-pressed={divisor === d} onClick={() => setDivisor(Number(d))}>
            {label}
          </button>
        ))}
      </div>
      <div className="cups-grid">
        {visible.map((c) => {
          const amount = portionMl(c.capacityMl, divisor)
          return (
            <button
              className="cup-tile"
              key={c.id}
              disabled={amount < 1}
              onClick={() => void choose(c)}
              aria-label={`+ ${amount} mL，${c.label}，${c.beverageLabel ?? beverageNames[c.beverage]}`}
            >
              <CupIcon icon={c.icon} />
              <strong>{c.label}</strong>
              <span>
                {c.beverageLabel ?? beverageNames[c.beverage]}
                {divisor !== 1 && ` · 整杯 ${c.capacityMl}\u00a0mL`}
              </span>
              <b>
                {c.capacityMl % divisor ? '约 ' : ''}+ {amount} mL
              </b>
            </button>
          )
        })}
      </div>
      {!visible.length && <p>收藏一只杯子，就可以在这里一键记录。</p>}
      <button className="custom-add" onClick={custom}>
        ＋ 自定义记录
      </button>
      {pending > 0 && <p role="status">正在保存 {pending} 笔…</p>}
      {error && <p role="alert">{error}</p>}
      {failed.map(({ command, message }) => (
        <div className="write-failure" key={command.commandId}>
          <p role="alert">
            {command.amountMl} mL 保存未确认。{message}
          </p>
          <button onClick={() => void submit(command)}>重试这笔记录</button>
        </div>
      ))}
    </section>
  )
}
