import { Capacitor } from '@capacitor/core'
import { ledger } from '../app/services'
import { updateBlocker, reserveUpdate, releaseUpdate } from './update-activity'

const entry = () => {
  const script = document.querySelector<HTMLScriptElement>('script[type=module][src]')
  return script ? new URL(script.src).pathname : ''
}
const styles = () =>
  Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet][href]'),
    (link) => new URL(link.href).pathname,
  )
type Offline = { shell: 'unknown' | 'web' | 'native'; update: string }
let state: Offline = { shell: Capacitor.isNativePlatform() ? 'native' : 'unknown', update: '' }
const listeners = new Set<() => void>()
function change(value: Partial<Offline>) {
  state = { ...state, ...value }
  listeners.forEach((fn) => fn())
}
export const offlineSnapshot = () => state
export const watchOffline = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function send<T>(worker: ServiceWorker, data: object, budget: number) {
  return new Promise<T>((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => {
      channel.port1.close()
      reject(new Error('当前无法确认其他页面或版本状态'))
    }, budget)
    channel.port1.onmessage = (e) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(e.data as T)
    }
    worker.postMessage(data, [channel.port2])
  })
}
export async function probeOffline() {
  if (Capacitor.isNativePlatform()) return
  const controller = navigator.serviceWorker?.controller
  if (!controller) {
    change({ shell: 'unknown' })
    return
  }
  const ready = await send<boolean>(
    controller,
    { type: 'CORE_STATUS', entry: entry(), styles: styles() },
    1800,
  ).catch(() => false)
  if (controller === navigator.serviceWorker.controller) change({ shell: ready ? 'web' : 'unknown' })
}
export async function registerOffline() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  const scope = new URL(import.meta.env.BASE_URL, location.href).href
  if (Capacitor.isNativePlatform()) {
    try {
      const owned = (await navigator.serviceWorker.getRegistrations()).filter((r) => r.scope === scope)
      await Promise.all(owned.map((r) => r.unregister()))
      if (!owned.length) return
      const activePage = () => !!document.querySelector('[data-boot-stage]') || !!updateBlocker()
      if (navigator.serviceWorker.controller && activePage()) {
        change({ update: '旧网页缓存已注销，完成当前操作后可重新打开安装版。' })
        return
      }
      // Cold legacy WebView only. A mounted page keeps its resources until the user leaves it.
      if (navigator.serviceWorker.controller) await ledger.drainWrites()
      if (activePage()) return
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((k) => k === 'water-app-v1' || k.startsWith('health-water-v3-'))
          .map((k) => caches.delete(k)),
      )
      if (navigator.serviceWorker.controller && !activePage()) location.reload()
    } catch {
      change({ update: '旧网页缓存状态暂时无法核对。' })
    }
    return
  }
  try {
    const registration = await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', {
      scope: import.meta.env.BASE_URL,
    })
    let approved: ServiceWorker | null = null
    let legacyWaiting: ServiceWorker | null = null
    let deferred = false
    function showLegacySteps(worker: ServiceWorker) {
      if (registration.waiting !== worker || legacyWaiting === worker) return
      legacyWaiting = worker
      document.getElementById('water-update')?.remove()
      offer()
    }
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data
      const waiting = registration.waiting
      if (data?.type === 'LEGACY_UPDATE_REQUIRED' && waiting && waiting === event.source)
        showLegacySteps(waiting)
      if (data?.type === 'RELEASE_UPDATE') releaseUpdate(data.id)
      if (data?.type === 'PREPARE_UPDATE' && event.ports[0]) {
        if (!registration.waiting || registration.waiting !== event.source) {
          event.ports[0].postMessage({ reason: 'changed' })
          return
        }
        const reason = reserveUpdate(data.id, data.discard === true)
        event.ports[0].postMessage({ reason, entry: entry(), styles: styles() })
      }
    })
    function offer() {
      const waiting = registration.waiting
      if (!waiting || !registration.active || !navigator.serviceWorker.controller) return
      if (!deferred) change({ update: '新版本已准备好' })
      if (deferred || document.getElementById('water-update')) return
      const banner = document.createElement('aside'),
        message = document.createElement('p')
      banner.id = 'water-update'
      banner.className = 'update-banner'
      banner.setAttribute('aria-label', '应用更新')
      message.setAttribute('role', 'status')
      const later = document.createElement('button')
      later.textContent = '稍后'
      later.onclick = () => {
        deferred = true
        banner.remove()
        change({ update: '更新已延后' })
      }
      banner.append(message, later)
      document.body.append(banner)
      if (legacyWaiting === waiting) {
        banner.classList.add('legacy-update')
        message.textContent = '已收到旧版的更新请求。旧页无法核对各窗口的草稿和保存进度。'
        const steps = document.createElement('ol')
        for (const text of [
          '回到每个应用标签页和独立窗口，逐个保存要保留的内容。若还在保存或保存失败，请留在原页处理。',
          '看到保存成功后，关闭所有应用窗口，最后关闭本页。',
          '重新打开原网址即可使用新版。想继续编辑，可选“稍后”。',
        ]) {
          const step = document.createElement('li')
          step.textContent = text
          steps.append(step)
        }
        banner.insertBefore(steps, later)
        return
      }
      void send<boolean>(waiting, { type: 'LEGACY_UPDATE_STATUS' }, 1800)
        .then((requested) => {
          if (requested === true) showLegacySteps(waiting)
        })
        .catch(() => {}) // Earlier workers understand only the existing confirmation handshake.
      message.textContent = '新版本已准备好，已提交的记录会保留。'
      const apply = document.createElement('button')
      apply.textContent = '确认更新'
      banner.insertBefore(apply, later)
      let discard = false
      apply.onclick = async () => {
        if (apply.disabled) return
        const reason = updateBlocker()
        if (reason === 'busy') {
          message.textContent = '有操作正在提交，请等待回执后再更新。'
          return
        }
        if (reason === 'draft' && !discard) {
          discard = true
          apply.textContent = '放弃本页未保存内容并更新'
          message.textContent = '本页有未保存的内容。可以选择稍后，返回编辑或保存。'
          return
        }
        apply.disabled = true
        later.disabled = true
        try {
          let drainTimer: ReturnType<typeof setTimeout> | undefined
          try {
            await Promise.race([
              ledger.drainWrites(),
              new Promise<never>((_, reject) => {
                drainTimer = setTimeout(() => reject(new Error('账本仍在等待事务，当前页面已保留。')), 3500)
              }),
            ])
          } finally {
            clearTimeout(drainTimer)
          }
          if (registration.waiting !== waiting) throw new Error('等待中的版本已变化，请重新检查更新。')
          approved = waiting
          const result = await send<string>(
            waiting,
            { type: 'ACTIVATE_UPDATE', id: crypto.randomUUID(), discard },
            6500,
          )
          if (result !== 'accepted')
            throw new Error(
              result === 'busy'
                ? '有窗口正在提交，请等待保存回执。'
                : result === 'older'
                  ? '有窗口仍在使用更早版本，请先保存并重新打开该页。'
                  : '其他窗口有未保存内容或尚未就绪。请先处理该页，再确认更新。',
            )
        } catch (error) {
          approved = null
          message.textContent = error instanceof Error ? error.message : '更新未确认，当前页面已保留。'
          change({ update: message.textContent })
          discard = false
          apply.textContent = '确认更新'
          apply.disabled = false
          later.disabled = false
          if (registration.waiting !== waiting) {
            banner.remove()
            offer()
          }
        }
      }
    }
    window.addEventListener('water-offer-update', () => {
      deferred = false
      offer()
    })
    function follow() {
      const worker = registration.installing
      if (!worker) {
        offer()
        return
      }
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') {
          deferred = false
          document.getElementById('water-update')?.remove()
          offer()
        }
        if (worker.state === 'redundant') change({ update: '新版本未完成安装，继续使用当前版本。' })
      })
    }
    registration.addEventListener('updatefound', follow)
    follow()
    offer()
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const controller = navigator.serviceWorker.controller
      if (approved && controller === approved) {
        location.reload()
        return
      }
      releaseUpdate()
      document.getElementById('water-update')?.remove()
      change({ update: '' })
      void probeOffline()
    })
    void probeOffline()
  } catch {
    change({ update: '离线缓存暂未确认，可继续使用当前页面。' })
  }
}
