export function errorMessage(e: unknown) {
  if (e instanceof Error) {
    if (e.name === 'QuotaExceededError')
      return '存储空间不足，已达到设备存储配额。保存尚未确认，请腾出空间后重试这笔操作。'
    if (e.name === 'AbortError') return '事务已中止，尚未确认保存。请保留本页并重试。'
    if (e.name === 'VersionError' || e.name === 'InvalidStateError')
      return '存储版本或连接已变化。请保留当前数据，关闭旧窗口后重新读取。'
    if (e.name === 'NotReadableError' || e.name === 'SecurityError')
      return '存储当前不可读。请保留原数据，检查存储权限。'
  }
  return e instanceof Error ? e.message : '操作未完成，请重试；已保存的数据仍保留'
}

export class ReminderScopeChanged extends Error {
  constructor() {
    super('资料已切换，请重新查看作息')
  }
}

export class LedgerProtocolError extends Error {
  constructor(readonly protocol: 'planProtocol' | 'rhythmProtocol') {
    super(
      protocol === 'planProtocol'
        ? '此账本使用 v5 目标计划，请使用支持新计划的本地版本'
        : '此账本已保存新版作息，请使用新版游客账本',
    )
  }
}

export class LedgerIdentityError extends Error {
  constructor() {
    super('本机账本标识异常，已暂停打开。')
  }
}
