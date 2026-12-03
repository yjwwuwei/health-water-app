import { useLayoutEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
export function Modal({
  title,
  busy,
  onClose,
  children,
  returnFocus,
  focusHeading,
}: {
  title: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
  focusHeading?: boolean
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const d = ref.current!
    const trigger = returnFocus?.current ?? (document.activeElement as HTMLElement | null)
    d.showModal()
    d.querySelector<HTMLElement>(focusHeading ? 'h2' : 'input, select, textarea')?.focus()
    return () => {
      d.close()
      queueMicrotask(() => {
        if (trigger?.isConnected) trigger.focus()
      })
    }
  }, [returnFocus, focusHeading])
  return (
    <dialog
      ref={ref}
      data-update-busy={busy}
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
          <h2 id={titleId} tabIndex={focusHeading ? -1 : undefined}>
            {title}
          </h2>
          <button className="icon-button" onClick={onClose} aria-label="关闭对话框">
            ×
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
