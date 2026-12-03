import { useState } from 'react'
import { ledger } from '../../app/services'
import { errorMessage } from '../../core/error'
import { readBackupFile, saveJson } from '../../platform/files'
import type { CheckedImport } from '../../core/backup'

export function RecoveryPanel({ retry }: { retry: () => void }) {
  const [backup, setBackup] = useState<{ raw: string; preview: CheckedImport }>()
  const [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false)
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section data-update-busy={busy} data-update-draft={!!backup} className="card" aria-label="恢复本地账本">
      <p>
        当前账本与上次使用时的标识不一致。导出只包含这份库中可读的游客记录，来源和完整性待核对。请保留原库和外部备份。
      </p>
      <button
        disabled={busy}
        onClick={() =>
          void run(async () =>
            setStatus(await saveJson('喝水-待核对账本.json', await ledger.exportFile('guest'))),
          )
        }
      >
        导出当前可读账本
      </button>
      <label>
        选择 v4 恢复备份或 v5 完整备份
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            setBackup(undefined)
            if (file)
              void run(async () => {
                const raw = await readBackupFile(file)
                setBackup({ raw, preview: await ledger.previewRecoveryFile(raw) })
              })
          }}
        />
      </label>
      {backup && (
        <>
          <p>
            备份中有 {backup.preview.total} 条实体、{backup.preview.cupCount} 只杯。保留本机冲突版本。将采用{' '}
            {backup.preview.deleted} 个删除标记，本机墓碑拦截 {backup.preview.blocked} 条。
            {Boolean(backup.preview.enriched) && `可补全 ${backup.preview.enriched} 条饮品快照。`}
          </p>
          {backup.preview.hold && <p>恢复这份计划会立即暂停普通提醒，之后需手动开启。</p>}
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await ledger.recoverLocalBackup(backup.raw, backup.preview)
                retry()
              })
            }
          >
            确认合并并重新打开
          </button>
        </>
      )}
      {backup && (
        <button disabled={busy} onClick={() => setBackup(undefined)}>
          取消恢复
        </button>
      )}
      <button disabled={busy} onClick={retry}>
        重试读取
      </button>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
    </section>
  )
}
