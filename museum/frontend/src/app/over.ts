export type Over = { close: (then?: () => void) => void; drop: () => void }

export function openOver(onEnd: () => void): Over {
  const root = document.documentElement
  let isOpen = true
  let after: (() => void) | undefined
  const drop = () => {
    if (!isOpen) return false
    isOpen = false
    root.toggleAttribute('data-over', false)
    window.removeEventListener('popstate', end)
    return true
  }
  const end = () => {
    if (!drop()) return
    onEnd()
    after?.()
  }
  history.pushState({ ...history.state, over: true }, '')
  root.toggleAttribute('data-over', true)
  window.addEventListener('popstate', end)
  return {
    drop,
    close(then) {
      if (!isOpen) return
      after = then
      history.back()
    },
  }
}
