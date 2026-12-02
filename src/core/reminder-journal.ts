export const journalLimit = 200,
  journalWeek = 7 * 86400000
export const journalEvents = {
  config: '偏好提交',
  sync: '原生同步',
  schedule: '安排候选',
  suppress: '抑制',
  reject: '动作拒绝',
  delivery: '普通通知',
  system: '系统变化',
  control: '提醒控制',
  test: '主动测试',
  feedback: '自愿反馈',
  fault: '本机故障',
}
export const journalReasons = {
  SAVED: '已保存',
  SYNCED: '已回读',
  WAIT: '等待候选',
  DUE: '候选到时',
  SYSTEM: '重新求解',
  DISABLED: '普通提醒关闭',
  CHANNEL: '通知开关受限',
  PERMISSION: '需要权限',
  PROTECTED: '当前规则保护',
  STALE: '摘要待核对',
  VERSION: '版本或配置未知',
  OLD_EVENT: '事件已失效',
  DUPLICATE: '已处理',
  CLOCK: '设备时间回拨',
  QUIET: '当前静音',
  ASLEEP: '清醒时段外',
  COOLDOWN: '冷却中',
  CAP: '已达日上限',
  PAUSED: '已暂停',
  EXPIRED: '已到期',
  NO_SLOT: '无候选',
  SNOOZE: '已稍后',
  RESUMED: '提前恢复',
  CANCELLED: '已取消',
  FAILED: '未确认',
  SUBMITTED: '已交给系统',
  SEEN: '自报看到',
  UNSEEN: '自报未看到',
  UNKNOWN_STATE: '状态未知',
}
export interface JournalRow {
  at: number
  event: keyof typeof journalEvents
  reason: keyof typeof journalReasons
  sent: boolean
  generation: number
}
export interface JournalView {
  rows: JournalRow[]
  enabled: boolean
  revision: number
  degraded: boolean
}
export type JournalOperation = 'read' | 'clear' | 'enable' | 'disable'
export interface JournalRequest {
  scope: string
  generation: number
  op: JournalOperation
  id?: string
  revision?: number
}
export function recentRows(rows: JournalRow[], now: number) {
  return rows
    .slice(-journalLimit)
    .filter(
      (r) =>
        !!r &&
        typeof r.event === 'string' &&
        typeof r.reason === 'string' &&
        Number.isSafeInteger(r.at) &&
        r.at <= now &&
        r.at > now - journalWeek &&
        Object.hasOwn(journalEvents, r.event) &&
        Object.hasOwn(journalReasons, r.reason) &&
        typeof r.sent === 'boolean' &&
        Number.isSafeInteger(r.generation) &&
        r.generation >= 0,
    )
}
export function diagnosticFile(rows: JournalRow[], now: number) {
  const events = recentRows(rows, now).map((r) => ({
    age: now - r.at < 3600000 ? 'within-hour' : now - r.at < 86400000 ? 'within-day' : 'within-week',
    event: r.event,
    reason: r.reason,
    submitted: r.sent,
    generation: r.generation,
  }))
  const contents = JSON.stringify({ format: 'water-reminder-diagnostics', version: 1, events }, null, 2)
  if (new TextEncoder().encode(contents).length > 65536) throw new Error('诊断文件超过 64 KiB')
  return contents
}
