import { useEffect, useSyncExternalStore } from 'react'
import { offlineSnapshot, watchOffline, probeOffline } from '../../platform/offline'

import { watchWrites, writeSnapshot } from '../../core/storage-health'

export function OfflineStatus({ online }: { online: boolean }) {
  const { shell, update } = useSyncExternalStore(watchOffline, offlineSnapshot)
  const writeState = useSyncExternalStore(watchWrites, writeSnapshot)
  useEffect(() => {
    void probeOffline()
  }, [online])
  return (
    <section className="card" aria-label="离线与恢复">
      <h2>离线与恢复</h2>
      <p>
        {online ? '网络已连接' : '当前离线'} · {writeState}
      </p>
      <p role="status">
        {shell === 'native'
          ? 'Android 安装包内含核心资源，更新请使用安装包。'
          : shell === 'web'
            ? '本版本的离线核心资源已确认。'
            : '尚未确认离线核心资源。首次离线打开需要此前已安装的缓存。'}
      </p>
      {update && (
        <p>
          {update}{' '}
          {update === '更新已延后' && (
            <button onClick={() => window.dispatchEvent(new Event('water-offer-update'))}>查看更新</button>
          )}
        </p>
      )}
      <p>存储出现问题时，请保留本应用数据。在本页保存可读账本。恢复外部文件前先查看导入预览。</p>
    </section>
  )
}
