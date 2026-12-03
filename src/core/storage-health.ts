import { storageProblem, storageHelp } from './startup'

let lastWrite = '账本可读，尚无本次会话的写入回执。'
const listeners = new Set<() => void>()
export const writeSnapshot = () => lastWrite
export function watchWrites(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function writeResult(result: { committed: true } | { error: unknown }) {
  lastWrite =
    'committed' in result
      ? '最近一次账本写入已提交。'
      : '最近一次账本写入未确认，可以查看历史或导出仍可读的数据。' +
        (storageProblem(result.error) === 'unknown' ? '' : storageHelp[storageProblem(result.error)])
  listeners.forEach((listener) => listener())
}
