import type { ProfileBinding } from './drink-contract'
import { LedgerIdentityError, LedgerProtocolError } from './error'

export const bootLabels = {
  shell: '启动页面',
  open: '打开本机数据库',
  blocked: '等待旧窗口释放数据库',
  upgrade: '准备数据库结构',
  identity: '核对账本身份',
  migration: '检查与迁移旧记录',
  binding: '核对当前资料',
  fence: '确认原生写入保护',
  firstRead: '读取首页记录',
  ready: '账本就绪',
}
export type BootStage = keyof typeof bootLabels
export const slowBootMs = 4000
export function storageProblem(e: unknown): keyof typeof storageHelp {
  if (e instanceof LedgerProtocolError) return e.protocol
  if (e instanceof LedgerIdentityError) return 'identity'
  switch ((e as { name?: string } | null)?.name) {
    case 'QuotaExceededError':
      return 'quota'
    case 'AbortError':
      return 'abort'
    case 'VersionError':
    case 'InvalidStateError':
      return 'version'
    case 'NotReadableError':
    case 'SecurityError':
      return 'unreadable'
    default:
      return 'unknown'
  }
}
export const storageHelp = {
  planProtocol: '此账本包含 v5 目标计划，请在支持新计划的本地版本中打开。',
  rhythmProtocol: '此账本已保存新版作息，请使用新版游客账本。',
  identity: '本机账本标识异常，已暂停打开。请先核对原有资料。',
  quota: '存储空间不足。请在保留本应用数据的前提下腾出设备空间，然后重试。',
  abort: '存储事务已中止。请保留此页，稍后重试。',
  version: '数据库连接或版本已变化。请保存其他窗口的工作并关闭旧页面，再重新读取。',
  unreadable: '目前无法读取本机存储。请检查浏览器的存储权限，并保留原数据。',
  unknown: '本机读取未完成。请保留原数据并重试。',
}
export class BootAttempt {
  private controller = new AbortController()
  readonly signal = this.controller.signal
  readonly started = performance.now()
  expectedBinding?: ProfileBinding | null
  readonly trace: { stage: BootStage; ms: number }[] = []
  constructor(
    readonly generation: number,
    private readonly changed: () => void,
  ) {}
  phase(stage: BootStage) {
    this.signal.throwIfAborted()
    if (this.trace.at(-1)?.stage === stage) return
    this.trace.push({ stage, ms: Math.round(performance.now() - this.started) })
    this.changed()
  }
  stop() {
    this.controller.abort()
  }
  protect<T extends { done: Promise<unknown>; abort(): void }>(tx: T): T {
    const abort = () => {
      try {
        tx.abort()
      } catch {
        /* already completed */
      }
    }
    this.signal.addEventListener('abort', abort, { once: true })
    const release = () => this.signal.removeEventListener('abort', abort)
    void tx.done.then(release, release)
    if (this.signal.aborted) {
      abort()
      this.signal.throwIfAborted()
    }
    return tx
  }
}
