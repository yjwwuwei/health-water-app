import { useEffect, useRef, useState } from 'react'
import { ledger } from '../../app/services'
import {
  type CheckedImport,
  type CsvFile,
  type ImportPoint,
  type ImportPolicy,
  type RestoreImpact,
} from '../../core/backup'
import type { ProfileBinding } from '../../core/drink-contract'
import { errorMessage } from '../../core/error'
import { readBackupFile, saveFile, saveJson } from '../../platform/files'
import { Modal } from '../../ui/Modal'

type SelectedFile = { name: string; raw: string; binding: ProfileBinding; preview: CheckedImport }
export function BackupCenter({ today }: { today: string }) {
  const input = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const selectedOwner = useRef<Promise<ProfileBinding> | null>(null)
  const request = useRef(0)
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [error, setError] = useState('')
  const [selected, setSelected] = useState<SelectedFile>()
  const [points, setPoints] = useState<ImportPoint[]>(),
    [pointsError, setPointsError] = useState(''),
    [restore, setRestore] = useState<RestoreImpact>()
  const [csv, setCsv] = useState<CsvFile>(),
    [range, setRange] = useState(false)
  const [start, setStart] = useState(today),
    [end, setEnd] = useState(today)
  useEffect(() => {
    let listRequest = 0
    const picker = input.current
    const cancelled = () => setStatus('已取消选取文件')
    picker?.addEventListener('cancel', cancelled)
    function refresh() {
      const n = ++listRequest
      void ledger
        .currentBinding('guest')
        .then((b) => ledger.importPoints(b))
        .then((rows) => {
          if (n === listRequest) {
            setPoints(rows)
            setPointsError('')
          }
        })
        .catch((e) => {
          if (n === listRequest) setPointsError(errorMessage(e))
        })
    }
    refresh()
    const off = ledger.subscribe(refresh)
    const invalidate = () => {
      request.current++
    }
    return () => {
      off()
      listRequest++
      invalidate()
      picker?.removeEventListener('cancel', cancelled)
    }
  }, [])
  async function run<T>(action: () => Promise<T>, done: (value: T) => void) {
    const n = ++request.current
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const result = await action()
      if (n === request.current) done(result)
    } catch (e) {
      if (n === request.current) setError(errorMessage(e))
    } finally {
      if (n === request.current) setBusy(false)
    }
  }
  function dismiss() {
    if (busy) return
    setSelected(undefined)
    setCsv(undefined)
    setRestore(undefined)
    setError('')
  }
  function choose() {
    setError('')
    setStatus('')
    selectedOwner.current = ledger.currentBinding('guest')
    void selectedOwner.current.catch(() => {})
    input.current?.click()
  }
  function previewFile(file: File) {
    const binding = selectedOwner.current
    void run(async () => {
      if (!binding) throw new Error('请重新选择当前资料的备份')
      const owner = await binding,
        raw = await readBackupFile(file)
      return { raw, name: file.name, binding: owner, preview: await ledger.prepareBackup(owner, raw, 'keep') }
    }, setSelected)
  }
  function changePolicy(value: ImportPolicy) {
    if (!selected) return
    void run(
      () => ledger.prepareBackup(selected.binding, selected.raw, value),
      (preview) => setSelected({ ...selected, preview }),
    )
  }
  const problem = error && <p role="alert">{error}</p>
  return (
    <section
      data-update-busy={busy}
      className="card backup-center"
      aria-label="备份中心"
      onClickCapture={(e) => {
        const el = e.target as HTMLElement
        if (!el.closest('dialog') && el.closest('button')) opener.current = el.closest('button')
      }}
    >
      <h2>备份中心</h2>
      <h3>游客账本 JSON</h3>
      <p>
        保存原 ID、版本、日期与时区、目标历史、删除标记、杯型、逐笔饮品快照和恢复关联。有计划修订时使用 v5
        完整备份，其余使用 v4。提醒偏好、操作日志、逐批快照及登录凭证不随文件导出。
      </p>
      <div className="action-grid">
        <button
          disabled={busy}
          onClick={() =>
            void run(
              async () => saveJson('健康喝水-' + today + '.json', await ledger.exportFile('guest')),
              setStatus,
            )
          }
        >
          导出 JSON 备份
        </button>
        <button id="backup-import" disabled={busy} onClick={choose}>
          导入 JSON 备份
        </button>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        aria-label="选择账本 JSON"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) previewFile(file)
        }}
      />
      <details>
        <summary>迁移前的旧资料</summary>
        <button
          disabled={busy}
          onClick={() =>
            void run(
              async () => saveJson('健康喝水-迁移前原始数据.json', await ledger.originalBackup()),
              setStatus,
            )
          }
        >
          导出迁移前原文
        </button>
      </details>
      <h3>分析用 CSV</h3>
      <p>包含有效饮水记录。旧日汇总保留日期，未知时刻和名称留空。恢复账本请选择 JSON。</p>
      <label>
        导出范围
        <select value={range ? 'range' : 'all'} onChange={(e) => setRange(e.target.value === 'range')}>
          <option value="all">全部有效记录</option>
          <option value="range">指定日期范围</option>
        </select>
      </label>
      {range && (
        <div className="action-grid">
          <label>
            起始日期
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            截止日期
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
      )}
      <button
        disabled={busy}
        onClick={() =>
          void run(
            async () =>
              ledger.exportCsv(await ledger.currentBinding('guest'), range ? { start, end } : undefined),
            setCsv,
          )
        }
      >
        预览 CSV 导出
      </button>
      <h3>本机导入恢复点</h3>
      <p>有实际变更的导入会在当前数据库留下恢复点。后续修改会受到版本保护。</p>
      {pointsError ? (
        <p role="alert">恢复点读取失败。{pointsError}</p>
      ) : !points ? (
        <p>正在读取恢复点…</p>
      ) : !points.length ? (
        <p>暂无导入恢复点</p>
      ) : (
        <ul>
          {points.map((p) => (
            <li key={p.id}>
              <span>
                {new Date(p.createdAt).toLocaleString()} · 实体 {p.rows}、杯型 {p.cups}、关联 {p.links}
              </span>{' '}
              {p.restored ? (
                '已撤回'
              ) : (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () => ledger.previewImportRestore(await ledger.currentBinding('guest'), p.id),
                      setRestore,
                    )
                  }
                >
                  预览撤回导入
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status">{status}</p>
      {!selected && !csv && !restore && problem}
      {selected && (
        <Modal title="确认导入备份" onClose={dismiss} returnFocus={opener}>
          <p>
            {selected.name} · v{selected.preview.version} · 当前游客资料
            <br />
            {selected.preview.range}
          </p>
          <p>
            {selected.preview.version !== 3
              ? 'SHA-256 完整性校验通过。文件来源和保密性需自行确认。'
              : 'v3 结构校验通过。此版本没有校验和或杯型快照。'}
          </p>
          <label>
            冲突策略
            <select
              disabled={busy}
              value={selected.preview.command.policy}
              onChange={(e) => changePolicy(e.target.value as ImportPolicy)}
            >
              <option value="keep">保留本机冲突版本</option>
              <option value="replace">采用备份冲突值</option>
            </select>
          </label>
          {selected.preview.planCount ? <p>将导入 {selected.preview.planCount} 项计划及其修订。</p> : null}
          {selected.preview.hold && <p>确认后现在先暂停普通提醒，取消或退出医嘱后需手动开启。</p>}
          <p>
            共 {selected.preview.total} 个实体。新增候选 {selected.preview.added}、相同{' '}
            {selected.preview.identical}、补全 {selected.preview.enriched}、内容冲突{' '}
            {selected.preview.conflicts}。 两种策略均采用删除标记。将删除本机有效记录{' '}
            {selected.preview.deleted} 个，本机墓碑拦截 {selected.preview.blocked} 个。
          </p>
          <p>
            备份含 {selected.preview.cupCount} 只杯，新增 {selected.preview.cupAdded}、还原初始杯型{' '}
            {selected.preview.cupDefaults}、冲突 {selected.preview.cupConflicts}。新增恢复关联{' '}
            {selected.preview.links}。 按当前策略共变更 {selected.preview.changed} 项。未涉及的记录保留。
          </p>
          {selected.preview.differenceCount > 0 && (
            <details>
              <summary>
                查看差异（显示 {selected.preview.differences.length} / {selected.preview.differenceCount}）
              </summary>
              <ul>
                {selected.preview.differences.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </details>
          )}
          {problem}
          <div className="action-grid">
            <button disabled={busy} onClick={dismiss}>
              取消
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run(
                  () => ledger.prepareBackup(selected.binding, selected.raw, selected.preview.command.policy),
                  (preview) => setSelected({ ...selected, preview }),
                )
              }
            >
              重新预览
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void run(
                  () => ledger.commitBackup(selected.preview, selected.raw),
                  (id) => {
                    setSelected(undefined)
                    setStatus(id ? '导入完成，已保存本机恢复点' : '导入完成，没有需要写入的变更')
                  },
                )
              }
            >
              确认导入
            </button>
          </div>
        </Modal>
      )}
      {csv && (
        <Modal title="确认导出 CSV" onClose={dismiss} returnFocus={opener}>
          <p>
            {range ? start + ' 至 ' + end : '全部有效记录'} · 共 {csv.count} 笔
            {csv.count ? ' · 实际日期 ' + csv.first + ' 至 ' + csv.last : ''}
          </p>
          <p>
            字段含记录 ID、类型、归属日期、UTC 发生时间、保存时区、容量
            mL、饮品与杯型历史名称、来源和旧汇总原始 UTC 日期。内含旧云账号或邮箱的 ID
            显示散列别名，可疑公式前缀以单引号保护。
          </p>
          {problem}
          <button disabled={busy} onClick={dismiss}>
            取消
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(
                () => saveFile('健康喝水-' + today + '.csv', csv.contents, 'text/csv'),
                (s) => {
                  setCsv(undefined)
                  setStatus(s)
                },
              )
            }
          >
            保存 CSV 文件
          </button>
        </Modal>
      )}
      {restore && (
        <Modal title="撤回这次导入" onClose={dismiss} returnFocus={opener}>
          {Boolean(restore.point.plans) && <p>涉及 {restore.point.plans} 项计划，将保留修订和取消记录。</p>}
          {restore.hold && <p>撤回后含医嘱计划，确认将立即暂停普通提醒。</p>}
          <p>
            将为 {restore.tombstone} 个导入新增项保留删除标记，恢复 {restore.previous} 项原值。本次涉及杯型{' '}
            {restore.point.cups} 只、关联 {restore.point.links} 个。
          </p>
          {restore.copies.length > 0 && (
            <>
              <p>原删除标记保留，以下记录将另建 ID 并关联原记录。</p>
              <ul>
                {restore.copies.map((c) => (
                  <li key={c.originalId}>
                    {c.originalId} → {c.entityId}
                  </li>
                ))}
              </ul>
            </>
          )}
          {problem}
          <button disabled={busy} onClick={dismiss}>
            取消
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(
                () => ledger.restoreImport(restore),
                () => {
                  setRestore(undefined)
                  setStatus('已撤回本次导入')
                },
              )
            }
          >
            确认撤回本次导入
          </button>
        </Modal>
      )}
    </section>
  )
}
