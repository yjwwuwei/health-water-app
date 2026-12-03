import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { BootAttempt, slowBootMs, storageProblem } from '../core/startup'

type State = 'loading' | 'ready' | 'failed' | 'stopped'
export function useLedgerStartup(open: (boot: BootAttempt) => Promise<void>) {
  const run = useEffectEvent(open)
  const active = useRef<BootAttempt | null>(null)
  const [attempt, setAttempt] = useState(1)
  const [state, setState] = useState<State>('loading')
  const [slow, setSlow] = useState(false)
  const [problem, setProblem] = useState<ReturnType<typeof storageProblem>>('unknown')
  const [trace, setTrace] = useState<BootAttempt['trace']>([])
  useEffect(() => {
    const boot = new BootAttempt(attempt, () => setTrace([...boot.trace]))
    active.current = boot
    const timer = setTimeout(() => {
      if (!boot.signal.aborted) setSlow(true)
    }, slowBootMs)
    queueMicrotask(async () => {
      if (boot.signal.aborted) return
      boot.phase('shell')
      try {
        await run(boot)
        boot.phase('ready')
        setState('ready')
      } catch (error) {
        if (!boot.signal.aborted) {
          setProblem(storageProblem(error))
          setState('failed')
        }
      } finally {
        clearTimeout(timer)
      }
    })
    const invalid = () => {
      boot.stop()
      setProblem('version')
      setState('failed')
    }
    window.addEventListener('water-storage-version', invalid)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('water-storage-version', invalid)
      boot.stop()
    }
  }, [attempt])
  function retry() {
    active.current?.stop()
    setTrace([])
    setSlow(false)
    setState('loading')
    setAttempt((n) => n + 1)
  }
  function stop() {
    active.current?.stop()
    setState('stopped')
  }
  return { state, slow, problem, trace, attempt, retry, stop }
}
