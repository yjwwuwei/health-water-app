export function Drop({ small = false }: { small?: boolean }) {
  return (
    <svg aria-hidden="true" width={small ? 22 : 36} height={small ? 28 : 44} viewBox="0 0 32 40" fill="none">
      <path d="M16 2C12 10 3 18 3 25a13 13 0 0026 0C29 18 20 10 16 2Z" fill="currentColor" />
      <path d="M9 25a7 7 0 007 7" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
