import { useState } from 'react'
import {
  diagnosticFile,
  journalEvents,
  journalReasons,
  type JournalOperation,
  type JournalRequest,
} from '../../core/reminder-journal'
import { ledger } from '../../app/services'
import { saveFile } from '../../platform/files'
import { reminderPlugin } from '../../platform/reminders'
import { verifyControl, type ControlSnapshot } from './control-state'

export function JournalPanel({
  s,
  busy,
  run,
}: {
  s: ControlSnapshot
  busy: boolean
  run: (work: (s: ControlSnapshot) => Promise<string>) => Promise<void>
}) {
  const [preview, setPreview] = useState<{ scope: string; revision: number; contents: string }>()
  const [clear, setClear] = useState(false)
  const log = s.journal
  const visible =
    preview && preview.scope === s.view.facts.scope && preview.revision === log?.revision
      ? preview
      : undefined
  async function access(op: JournalOperation) {
    const request: JournalRequest = {
      scope: s.view.facts.scope,
      generation: s.status?.generation ?? s.config.revision ?? 0,
      op,
      id: crypto.randomUUID(),
      revision: log?.revision,
    }
    const call = (req: JournalRequest) =>
      s.status ? reminderPlugin.journal(req) : ledger.webJournal(s.view.binding.ownerProfileId, req)
    const receipt = await call(request)
    const after = await call({ ...request, op: 'read' })
    if (after.revision !== receipt.revision || after.enabled !== receipt.enabled)
      throw new Error('日志操作待核对')
    setClear(false)
    setPreview(undefined)
    return op === 'clear' ? '解释日志已清理' : after.enabled ? '已开启本机解释日志' : '已关闭本机解释日志'
  }
  return (
    <section aria-label="本机解释日志">
      <h3>本机解释日志</h3>
      {!log ? (
        <p>日志暂不可读，可刷新诊断重试。</p>
      ) : (
        <>
          <p>
            {log.enabled ? '记录中' : '记录已关闭'} · 最多 200 条，保留 7 天。
            {log.degraded && '部分写入未确认。'}
            清理后，暂停、发送次数和操作回执继续生效。
          </p>
          {log.rows.length ? (
            <details>
              <summary>最近 {log.rows.length} 条决策</summary>
              <ol className="control-log">
                {[...log.rows].reverse().map((r, i) => (
                  <li key={i}>
                    <time>{new Date(r.at).toLocaleString('zh-CN')}</time> · {journalEvents[r.event]} ·{' '}
                    {journalReasons[r.reason]}
                    {' · '}
                    {r.sent ? '已提交系统' : '未发送'} · 代际 {r.generation}
                  </li>
                ))}
              </ol>
            </details>
          ) : (
            <p>暂无决策记录</p>
          )}
          <div className="control-buttons">
            <button
              disabled={busy}
              onClick={() => void run(() => access(log.enabled ? 'disable' : 'enable'))}
            >
              {log.enabled ? '关闭日志' : '开启日志'}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setPreview(undefined)
                setClear(true)
              }}
            >
              清理日志
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setClear(false)
                setPreview({
                  scope: s.view.facts.scope,
                  revision: log.revision,
                  contents: diagnosticFile(log.rows, s.now),
                })
              }}
            >
              预览脱敏诊断
            </button>
          </div>
          {clear && (
            <div>
              <p>清理本资料的解释记录？</p>
              <button disabled={busy} onClick={() => void run(() => access('clear'))}>
                确认清理日志
              </button>
              <button disabled={busy} onClick={() => setClear(false)}>
                保留日志
              </button>
            </div>
          )}
          {visible && (
            <div className="control-export">
              <h4>诊断文件预览</h4>
              <p>JSON 仅含事件、原因、粗略时间段、提交标志和代际。此文件仅用于诊断，无法恢复饮水账本。</p>
              <pre tabIndex={0} aria-label="诊断 JSON">
                {visible.contents}
              </pre>
              <div className="control-buttons">
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await verifyControl(s)
                      const request: JournalRequest = {
                        scope: s.view.facts.scope,
                        generation: s.status?.generation ?? s.config.revision ?? 0,
                        op: 'read',
                      }
                      const current = s.status
                        ? await reminderPlugin.journal(request)
                        : await ledger.webJournal(s.view.binding.ownerProfileId, request)
                      if (current.revision !== visible.revision) throw new Error('日志已变更，请重新预览')
                      const result = await saveFile(
                        'reminder-diagnostics.json',
                        visible.contents,
                        'application/json',
                      )
                      setPreview(undefined)
                      return result
                    })
                  }
                >
                  确认导出诊断文件
                </button>
                <button disabled={busy} onClick={() => setPreview(undefined)}>
                  取消导出
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
