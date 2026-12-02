import { useCallback, useEffect, useRef, useState } from 'react'
import { JournalPanel } from './JournalPanel'
import { reconcileExecution } from '../../application/reminder-execution'
import { lockReminders } from './reminder-settings'
import { ControlActions } from './ControlActions'
import { ledger } from '../../app/services'
import { errorMessage } from '../../core/error'
import { reasons } from '../../core/reminder-rhythm'
import type { Profile } from '../../core/types'
import { nativeAndroid, reminderPlugin, requestNotifications } from '../../platform/reminders'
import { Modal } from '../../ui/Modal'
import { readControl, verifyControl, type ControlSnapshot } from './control-state'

const words = {
  granted: '已授权',
  ungranted: '尚未授权',
  denied: '未获准（已申请）',
  'not-required': '此系统无需此项',
  enabled: '已开启',
  blocked: '已关闭',
  missing: '渠道尚未创建',
  unknown: '未知，请刷新重试',
  visible: '系统中可见',
  absent: '当前未在系统中查到',
}
const word = (key?: keyof typeof words) => words[key ?? 'unknown']
export const localInstant = (at?: number | null) => (at ? new Date(at).toLocaleString('zh-CN') : '无')
const receiptText = {
  submitted: '测试通知已提交系统',
  unknown: '测试提交结果未知，可查看系统活动回读',
  permission: '请先申请系统通知权限',
  blocked: '应用通知或渠道已关闭，请检查系统设置',
  cooldown: '一分钟内已测试过，请稍后再试',
}

export function ControlCenter({
  profile,
  native,
  close,
  returnFocus,
}: {
  profile: Profile
  native: boolean
  close: () => void
  returnFocus?: React.RefObject<HTMLElement | null>
}) {
  const [snapshot, setSnapshot] = useState<ControlSnapshot>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState<{
    scope: string
    id: string
    generation: number
    revision: number
  }>()
  const live = useRef(false),
    serial = useRef(0),
    submitting = useRef(false)
  const refresh = useCallback(async () => {
    const token = ++serial.current
    try {
      const next = await readControl(profile, native)
      if (live.current && token === serial.current) {
        setSnapshot(next)
        setError('')
      }
    } catch (e) {
      if (live.current && token === serial.current) {
        setSnapshot(undefined)
        setError(errorMessage(e))
      }
    }
  }, [profile, native])
  useEffect(() => {
    live.current = true
    const foreground = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const systemReturn = native
      ? reminderPlugin.addListener('settingsReturned', () => void refresh()).catch(() => undefined)
      : undefined
    queueMicrotask(foreground)
    window.addEventListener('water-reminder-synced', foreground)
    const unsubscribe = ledger.subscribe(foreground)
    window.addEventListener('focus', foreground)
    document.addEventListener('visibilitychange', foreground)
    return () => {
      live.current = false
      void systemReturn?.then((listener) => listener?.remove())
      window.removeEventListener('water-reminder-synced', foreground)
      unsubscribe()
      window.removeEventListener('focus', foreground)
      document.removeEventListener('visibilitychange', foreground)
    }
  }, [refresh, native])
  useEffect(() => {
    const at = snapshot?.status?.history?.pausedUntil
    if (!at || !snapshot || at <= snapshot.now) return
    const timer = window.setTimeout(() => void refresh(), Math.min(at - Date.now() + 50, 86400000))
    return () => clearTimeout(timer)
  }, [snapshot, refresh])
  async function run(work: (s: ControlSnapshot) => Promise<string>) {
    if (submitting.current || !snapshot) return
    submitting.current = true
    setBusy(true)
    setMessage('正在核对本机状态…')
    try {
      await verifyControl(snapshot)
      if (!live.current) return
      const result = await work(snapshot)
      await verifyControl(snapshot)
      if (live.current) setMessage(result)
    } catch (e) {
      if (live.current) setMessage(errorMessage(e))
    } finally {
      submitting.current = false
      if (live.current) {
        setBusy(false)
        await refresh()
      }
    }
  }
  const s = snapshot,
    d = s?.status?.diagnostics
  const status = s?.bound ? s.status : undefined
  return (
    <Modal busy={busy} title="提醒控制中心" onClose={close} returnFocus={returnFocus} focusHeading>
      <div className="reminder-control">
        <p>
          检测时间 {localInstant(d?.checkedAt ?? s?.now)}{' '}
          <button onClick={() => void refresh()}>刷新诊断</button>
        </p>
        {error && <p role="alert">状态未知。{error}</p>}
        {s && (
          <>
            <dl className="control-facts">
              <dt>平台</dt>
              <dd>
                {native
                  ? 'Android 安装版'
                  : nativeAndroid
                    ? 'Android 安装版 · 提醒接口不可用'
                    : '网页版 · 仅本机预览'}
              </dd>
              {native && (
                <>
                  <dt>运行时通知权限</dt>
                  <dd>{word(d?.runtime)}</dd>
                  <dt>应用总通知</dt>
                  <dd>{word(d?.appSwitch)}</dd>
                  <dt>饮水提醒渠道</dt>
                  <dd>{word(d?.channel)}</dd>
                </>
              )}
              <dt>静音时段</dt>
              <dd>{s.quiet === undefined ? '未知' : s.quiet ? '当前静音' : '当前未静音'}</dd>
              <dt>普通提醒偏好</dt>
              <dd>{s.config.enabled ? '已开启' : '已关闭'}</dd>
              <dt>医嘱保护</dt>
              <dd>{s.view.facts.hold ? '普通提醒受保护' : '当前无医嘱暂停'}</dd>
              <dt>作息候选</dt>
              <dd>
                {localInstant(s.candidate.nextAt)} · {reasons[s.candidate.reason]}
              </dd>
              <dt>执行摘要</dt>
              <dd>
                {!native
                  ? nativeAndroid
                    ? '原生摘要未知'
                    : '无 Android 执行摘要'
                  : !s.synced
                    ? '等待原生协调'
                    : status?.fresh
                      ? '已同步，覆盖今天'
                      : '已同步，事实已过期或未知'}
              </dd>
              {native && (
                <>
                  <dt>配置代际</dt>
                  <dd>{status?.generation ?? '未知'}</dd>
                  <dt>下次原生预计</dt>
                  <dd>
                    {status ? localInstant(status.nextAt) : '未知'}
                    {status?.reason && ' · ' + reasons[status.reason]}
                  </dd>
                  <dt>普通活动通知</dt>
                  <dd>{word(d?.ordinary)}</dd>
                </>
              )}
            </dl>
            {native ? (
              <>
                <p>系统节电和厂商后台策略可能延后提醒，本机无法可靠检测这些限制。</p>
                <div className="control-buttons">
                  <button
                    disabled={busy || !d || d.runtime === 'granted' || d.runtime === 'not-required'}
                    onClick={() =>
                      void run(async () => {
                        await requestNotifications()
                        return '权限请求已返回，请查看回读结果'
                      })
                    }
                  >
                    申请通知权限
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await reminderPlugin.openSettings({ target: 'app' })
                        return '已打开应用通知设置'
                      })
                    }
                  >
                    应用通知设置
                  </button>
                  <button
                    disabled={busy || !['enabled', 'blocked'].includes(d?.channel ?? '')}
                    onClick={() =>
                      void run(async () => {
                        await reminderPlugin.openSettings({ target: 'channel' })
                        return '已打开提醒渠道设置'
                      })
                    }
                  >
                    提醒渠道设置
                  </button>
                </div>
                {!s.synced && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await lockReminders(() => reconcileExecution(ledger, s.view))
                        return '已重新读取本机偏好与原生执行摘要'
                      })
                    }
                  >
                    重新同步已存作息
                  </button>
                )}
                <h3>测试通知</h3>
                <p>
                  使用普通提醒的渠道，每分钟最多一次。暂停和医嘱保护期间也可自愿测试，普通提醒开关及发送次数保持原值。
                </p>
                <button
                  disabled={busy || !s.synced || !status?.control}
                  onClick={() =>
                    void run(async () => {
                      const id = crypto.randomUUID()
                      const result = await reminderPlugin.testNotification({
                        id,
                        revision: status!.control!.revision,
                        scope: s.view.facts.scope,
                        generation: status!.generation!,
                      })
                      if (live.current && result.receipt === 'submitted')
                        setSubmitted({
                          scope: s.view.facts.scope,
                          id,
                          generation: status!.generation!,
                          revision: status!.control!.revision,
                        })
                      return receiptText[result.receipt]
                    })
                  }
                >
                  发送测试通知
                </button>
                <p>测试通知回读 · {word(d?.test)}</p>
                {submitted?.scope === s.view.facts.scope &&
                  submitted.generation === status?.generation &&
                  submitted.revision === status?.control?.revision && (
                    <div className="control-buttons">
                      {['我看到了', '没看到'].map((label) => (
                        <button
                          key={label}
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await reminderPlugin.testFeedback({
                                scope: s.view.facts.scope,
                                generation: status!.generation!,
                                revision: status!.control!.revision,
                                testId: submitted.id,
                                value: label === '我看到了' ? 'SEEN' : 'UNSEEN',
                              })
                              setSubmitted(undefined)
                              return '本机反馈：' + label
                            })
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
              </>
            ) : (
              <p>
                {nativeAndroid
                  ? '无法读取原生权限、渠道或投递状态。仍可继续记水。'
                  : '系统权限、渠道和后台投递需在 Android 安装版检查。网页可离线记录和预览作息。'}
              </p>
            )}
            {(native || !nativeAndroid) && (
              <ControlActions
                key={s.view.facts.scope}
                s={s}
                busy={busy}
                run={run}
                active={() => live.current}
              />
            )}
            <JournalPanel key={'log-' + s.view.facts.scope} s={s} busy={busy} run={run} />
          </>
        )}
        <p role="status" aria-live="polite">
          {message}
        </p>
      </div>
    </Modal>
  )
}
