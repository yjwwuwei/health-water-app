import { registerPlugin } from '@capacitor/core'
import { nativeAndroid } from './reminders'
import { backupBytes } from '../core/backup'
type FileMime = 'application/json' | 'text/csv'
export function readBackupFile(file: File) {
  if (file.size > backupBytes) throw new Error('备份超过 32 MiB')
  return file.text()
}
const files = registerPlugin<{
  save(options: { name: string; contents: string; mime: FileMime }): Promise<{ saved: boolean }>
}>('WaterFiles')
export async function saveFile(name: string, contents: string, mime: FileMime) {
  const suffix = mime === 'application/json' ? '.json' : mime === 'text/csv' ? '.csv' : ''
  if (!suffix || !name.endsWith(suffix) || /[/\\]/.test(name)) throw new Error('文件名或类型无效')
  const blob = new Blob([contents], { type: mime + ';charset=utf-8' })
  if (blob.size > backupBytes) throw new Error('文件超过 32 MiB')
  if (nativeAndroid) {
    if (!(await files.save({ name, contents, mime })).saved) return '已取消保存'
    return '系统文件已保存'
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return '已发起下载，请在浏览器下载列表中查看'
}
export async function saveJson(name: string, value: unknown) {
  return saveFile(name, JSON.stringify(value), 'application/json')
}
