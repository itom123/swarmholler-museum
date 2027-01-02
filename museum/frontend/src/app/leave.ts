type Ask = (go: () => void) => void
type Held = { ask: Ask; entry: number; isReturning: boolean }

let held: Held | null = null

const entryOf = (state: { entry?: number } | null) => state?.entry ?? 0

window.addEventListener('popstate', (event) => {
  if (!held || !event.state && location.hash) return
  event.stopImmediatePropagation()
  if (held.isReturning) {
    held.isReturning = false
    return
  }
  const back = entryOf(event.state) < held.entry ? 1 : -1
  held.isReturning = true
  history.go(back)
  held.ask(() => history.go(-back))
})

export const mayLeave = (go: () => void) => (held ? held.ask(go) : go())

export function holdPage(ask: Ask, follow: (address: string) => void): () => void {
  const mine: Held = { ask, entry: entryOf(history.state), isReturning: false }
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]')
    if (!link || link.target === '_blank' || link.origin !== location.origin || (link.pathname === location.pathname && link.search === location.search)) return
    event.preventDefault()
    event.stopPropagation()
    ask(() => follow(link.pathname + link.search))
  }
  const onClose = (event: BeforeUnloadEvent) => event.preventDefault()
  held = mine
  document.addEventListener('click', onClick, true)
  window.addEventListener('beforeunload', onClose)
  return () => {
    if (held === mine) held = null
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('beforeunload', onClose)
  }
}
