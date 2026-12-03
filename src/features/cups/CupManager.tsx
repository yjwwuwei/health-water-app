import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { beverageNames, parseMl, type CupTemplate, type KnownBeverage } from '../../core/drink-contract'
import { errorMessage } from '../../core/error'
import { CupIcon } from './CupShelf'

export function CupManager({
  cups,
  onSave,
  onClose,
}: {
  cups: CupTemplate[]
  onSave: (cup: CupTemplate) => Promise<void>
  onClose: () => void
}) {
  const [selected, setSelected] = useState<CupTemplate>(),
    [capacity, setCapacity] = useState('')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  function edit(cup: CupTemplate) {
    setSelected({ ...cup })
    setCapacity(String(cup.capacityMl))
    setError('')
  }
  async function save(cup: CupTemplate) {
    setBusy(true)
    setError('')
    try {
      await onSave(cup)
      setSelected(undefined)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      busy={busy}
      title={selected ? '编辑杯子' : '我的杯子'}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      {selected ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            try {
              void save({ ...selected, capacityMl: parseMl(capacity) })
            } catch (err) {
              setError(errorMessage(err))
            }
          }}
        >
          <label>
            杯子名称
            <input
              autoFocus
              required
              maxLength={32}
              value={selected.label}
              onChange={(e) => setSelected({ ...selected, label: e.target.value })}
            />
          </label>
          <label>
            整杯容量（mL）
            <input
              required
              inputMode="numeric"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </label>
          <label>
            饮品
            <select
              aria-label="饮品"
              value={selected.beverage}
              onChange={(e) =>
                setSelected({
                  ...selected,
                  beverage: e.target.value as KnownBeverage,
                  beverageLabel: undefined,
                })
              }
            >
              {Object.entries(beverageNames)
                .filter(([id]) => id !== 'legacy-unspecified')
                .map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          {selected.beverage === 'other' && (
            <label>
              自定义饮品名称
              <input
                maxLength={32}
                value={selected.beverageLabel ?? ''}
                onChange={(e) => setSelected({ ...selected, beverageLabel: e.target.value || undefined })}
              />
            </label>
          )}
          <label>
            杯型
            <select
              aria-label="杯型"
              value={selected.icon}
              onChange={(e) => setSelected({ ...selected, icon: e.target.value as CupTemplate['icon'] })}
            >
              <option value="glass">玻璃杯</option>
              <option value="mug">马克杯</option>
              <option value="bottle">水瓶</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={selected.favorite}
              onChange={(e) => setSelected({ ...selected, favorite: e.target.checked })}
            />
            收藏到首页
          </label>
          <div className="action-grid">
            <button type="button" disabled={busy} onClick={() => setSelected(undefined)}>
              返回杯子列表
            </button>
            <button className="primary" disabled={busy}>
              保存杯子
            </button>
          </div>
        </form>
      ) : (
        <>
          <ul className="cup-library">
            {cups.map((c) => (
              <li key={c.id}>
                <CupIcon icon={c.icon} />
                <div>
                  <strong>{c.label}</strong>
                  <p>
                    {c.capacityMl} mL · {c.beverageLabel ?? beverageNames[c.beverage]}
                    {c.archivedAt !== null ? ' · 已归档' : ''}
                  </p>
                </div>
                <button disabled={busy} aria-label={'编辑杯子 ' + c.label} onClick={() => edit(c)}>
                  编辑
                </button>
                <button
                  disabled={busy}
                  aria-label={(c.archivedAt === null ? '归档 ' : '恢复 ') + c.label}
                  onClick={() => void save({ ...c, archivedAt: c.archivedAt === null ? Date.now() : null })}
                >
                  {c.archivedAt === null ? '归档' : '恢复'}
                </button>
              </li>
            ))}
          </ul>
          <button
            className="primary full"
            onClick={() =>
              edit({
                id: crypto.randomUUID(),
                label: '',
                capacityMl: 250,
                beverage: 'water',
                icon: 'glass',
                favorite: true,
                sortOrder: Math.max(-1, ...cups.map((c) => c.sortOrder)) + 1,
                archivedAt: null,
              })
            }
          >
            添加杯子
          </button>
          <p className="caption">
            咖啡因与糖含量未估算。更改杯子只影响以后的记录。历史保留记录时的杯名、容量和饮品。
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}
