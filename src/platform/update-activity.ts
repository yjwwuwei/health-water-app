let pending = 0
let reservation = ''
let releaseTimer: ReturnType<typeof setTimeout> | undefined

export async function withPendingWrite<T>(work: () => Promise<T>): Promise<T> {
  if (reservation) throw new Error('正在确认版本切换，请稍后再提交。')
  pending++
  try {
    return await work()
  } finally {
    pending--
  }
}
export function updateBlocker() {
  if (pending || document.querySelector('[data-update-busy="true"]')) return 'busy'
  if (document.querySelector('dialog[open], [data-update-draft="true"], .write-failure')) return 'draft'
  return ''
}
function stopInput(e: Event) {
  if (reservation) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
}
const inputEvents = ['click', 'beforeinput', 'keydown', 'submit', 'change', 'drop']
export function releaseUpdate(id?: string) {
  if (id && id !== reservation) return
  reservation = ''
  clearTimeout(releaseTimer)
  inputEvents.forEach((t) => document.removeEventListener(t, stopInput, true))
}
export function reserveUpdate(id: string, discard: boolean) {
  const reason = updateBlocker()
  if (reservation || reason === 'busy' || (reason === 'draft' && !discard)) return reason || 'busy'
  reservation = id
  inputEvents.forEach((t) => document.addEventListener(t, stopInput, true))
  releaseTimer = setTimeout(() => releaseUpdate(id), 12000)
  return ''
}
