import { useLayoutEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
export function Modal({
  title,
  onClose,
  children,
  returnFocus,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const d = ref.current!
    const trigger = returnFocus?.current ?? (document.activeElement as HTMLElement | null)
    d.showModal()
    d.querySelector<HTMLElement>('input, select, textarea')?.focus()
    return () => {
      d.close()
      queueMicrotask(() => {
        if (trigger?.isConnected) trigger.focus()
      })
    }
  }, [returnFocus])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section className="modal-content">
        <header className="section-heading">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="关闭对话框">
            ×
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
