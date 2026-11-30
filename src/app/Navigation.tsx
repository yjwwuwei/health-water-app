export type Tab = 'today' | 'history' | 'settings'
export function Navigation({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  return (
    <nav className="bottom-nav" aria-label="主要导航">
      {(
        [
          ['today', '◉', '今天'],
          ['history', '▦', '历史'],
          ['settings', '⚙', '设置'],
        ] as const
      ).map(([id, icon, label]) => (
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
          <span aria-hidden="true">{icon}</span>
          {label}
        </button>
      ))}
    </nav>
  )
}
