const DOUBLE_MS = 300
const STILL_PX = 24

export type Point = { x: number; y: number }
type Zoom = { least: number; most: number; close: number; now: () => number; set: (zoom: number, at: Point) => void }

export function zoomAround(box: HTMLElement, item: HTMLElement, { x, y }: Point, change: () => void) {
  const was = item.getBoundingClientRect()
  const [across, down] = [(x - was.left) / was.width, (y - was.top) / was.height]
  change()
  const now = item.getBoundingClientRect()
  box.scrollBy({ left: now.left + across * now.width - x, top: now.top + down * now.height - y, behavior: 'instant' })
}

export function pinch(box: HTMLElement, { least, most, close, now, set }: Zoom) {
  let hold: { gap: number; zoom: number } | null = null
  let start: Point | null = null
  let last: Point & { time: number } = { x: 0, y: 0, time: 0 }
  const gapOf = ([a, b]: Touch[]) => Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY)
  const isNear = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < STILL_PX

  box.addEventListener('touchstart', (event) => {
    const touches = [...event.touches]
    start = touches.length === 1 ? { x: touches[0]!.clientX, y: touches[0]!.clientY } : null
    if (touches.length !== 2) return
    hold = { gap: gapOf(touches), zoom: now() }
    if (event.cancelable) event.preventDefault()
  }, { passive: false })
  box.addEventListener('touchmove', (event) => {
    const touches = [...event.touches]
    if (!hold || touches.length !== 2 || !event.cancelable) return
    event.preventDefault()
    const [a, b] = touches
    set(Math.max(least, Math.min(most, (hold.zoom * gapOf(touches)) / hold.gap)), { x: (a!.clientX + b!.clientX) / 2, y: (a!.clientY + b!.clientY) / 2 })
  }, { passive: false })
  box.addEventListener('touchend', (event) => {
    if (event.touches.length < 2) hold = null
    const { clientX: x, clientY: y } = event.changedTouches[0]!
    const isTap = !!start && isNear(start, { x, y })
    start = null
    if (!isTap) return
    if (event.timeStamp - last.time > DOUBLE_MS || !isNear(last, { x, y })) {
      last = { x, y, time: event.timeStamp }
      return
    }
    last.time = 0
    if (event.cancelable) event.preventDefault()
    set(now() > 1.01 ? 1 : close, { x, y })
  }, { passive: false })
  box.addEventListener('touchcancel', () => { hold = start = null })
}
