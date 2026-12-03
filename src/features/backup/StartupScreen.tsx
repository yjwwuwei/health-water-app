import { useState } from 'react'
import { readLegacy } from '../../data/migration'
import { saveJson } from '../../platform/files'
import { Drop } from '../../ui/Drop'
import { bootLabels, storageHelp } from '../../core/startup'
import type { useLedgerStartup } from '../../app/useLedgerStartup'
import { RecoveryPanel } from './RecoveryPanel'

export function StartupScreen({ boot }: { boot: ReturnType<typeof useLedgerStartup> }) {
  const stage = boot.trace.at(-1)?.stage ?? 'shell'
  const waiting = boot.state === 'loading'
  const [rawStatus, setRawStatus] = useState('')
  const [exporting, setExporting] = useState(false)
  async function exportLegacy() {
    setExporting(true)
    try {
      const data = await readLegacy()
      if (!data.records.length && !data.settings.length && data.localStorage === null) {
        setRawStatus('未发现可导出的旧版原始资料。')
        return
      }
      setRawStatus(await saveJson('喝水-旧版迁移来源.json', data))
    } catch {
      setRawStatus('无法完整读取旧版来源，未生成文件。')
    } finally {
      setExporting(false)
    }
  }
  return (
    <main
      data-update-busy={waiting || exporting}
      className="boot startup"
      data-boot-state={boot.state}
      data-boot-problem={boot.state === 'failed' ? boot.problem : undefined}
      data-boot-stage={stage}
      data-boot-generation={boot.attempt}
      data-boot-trace={JSON.stringify(boot.trace)}
    >
      <Drop />
      <h1>健康喝水</h1>
      {waiting ? (
        <p role="status">正在读取本地记录…</p>
      ) : boot.state === 'stopped' ? (
        <p role="status">已停止本次打开，可重新读取原账本。</p>
      ) : (
        <p role="alert">{storageHelp[boot.problem]}</p>
      )}
      {(!waiting || boot.slow || stage === 'blocked') && (
        <section className="card startup-actions" aria-label="启动与恢复">
          {waiting && <p role="status">仍在等待 · {bootLabels[stage]}。可以留在此页继续等待。</p>}
          {stage === 'blocked' && <p>请先保存并关闭使用此账本的旧标签页。</p>}
          {boot.problem === 'identity' && boot.state === 'failed' ? (
            <RecoveryPanel retry={boot.retry} />
          ) : (
            <p>保留此应用的数据和已有备份。当前尚未确认账本可用，完整导出需在成功读取后进行。</p>
          )}
          {!(boot.problem === 'identity' && boot.state === 'failed') && (
            <button onClick={boot.retry}>重试读取</button>
          )}
          {waiting && <button onClick={boot.stop}>停止等待</button>}
          {boot.state === 'failed' && stage === 'migration' && (
            <>
              <p>可单独保存旧版本的迁移来源，用于核对原始资料。</p>
              <button disabled={exporting} onClick={() => void exportLegacy()}>
                导出旧版原始资料
              </button>
            </>
          )}
          {rawStatus && <p role="status">{rawStatus}</p>}
          <details>
            <summary>查看启动诊断</summary>
            <ol>
              {boot.trace.map(({ stage, ms }, i) => (
                <li key={i}>
                  {bootLabels[stage]} · {stage} · {ms} ms
                </li>
              ))}
            </ol>
            <p>从本页启动尝试开始计时。</p>
          </details>
        </section>
      )}
    </main>
  )
}
