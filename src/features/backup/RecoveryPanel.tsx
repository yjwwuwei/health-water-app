import { useState } from 'react'
import { ledger } from '../../app/services'
import { errorMessage } from '../../core/error'
import { saveJson } from '../../platform/files'
import type { ImportPreview } from '../../application/repository-port'

export function RecoveryPanel({ retry }: { retry: () => void }) {
  const [backup, setBackup] = useState<{ raw: string; preview: ImportPreview }>()
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card" aria-label="恢复本地账本">
      <p>当前账本与上次使用时的标识不一致。请先保留可读数据，再选择完整的本地版备份。</p>
      <button
        disabled={busy}
        onClick={() =>
          void run(async () => saveJson('喝水-待核对账本.json', await ledger.exportFile('guest')))
        }
      >
        导出当前可读账本
      </button>
      <label>
        选择 v4 恢复备份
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
                if (file.size > 32 * 1024 * 1024) throw Error('备份超过 32 MiB')
                const raw = await file.text()
                if (JSON.parse(raw)?.version !== 4) throw Error('请选择完整 v4 备份')
                setBackup({ raw, preview: await ledger.previewImport('guest', raw) })
              })
          }}
        />
      </label>
      {backup && (
        <>
          <p>
            备份中有 {backup.preview.total} 条实体、{backup.preview.cupCount}{' '}
            只杯。已有冲突保留本机内容和删除标记。
            {Boolean(backup.preview.enriched) && `可补全 ${backup.preview.enriched} 条饮品快照。`}
          </p>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await ledger.recoverLocalBackup(backup.raw)
                retry()
              })
            }
          >
            确认合并并重新打开
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
