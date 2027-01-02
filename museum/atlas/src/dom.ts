type Attributes = Record<string, unknown>
type Child = Node | string | null | undefined | false

function dress(node: Element, attributes: Attributes, children: Child[]) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value as EventListener)
    else if (name === 'text') node.textContent = String(value)
    else node.setAttribute(name, value === true ? '' : String(value))
  }
  node.append(...children.filter((child): child is Node | string => child != null && child !== false))
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]) {
  const node = document.createElement(tag)
  dress(node, attributes, children)
  return node
}

export function sv<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  dress(node, attributes, children)
  return node
}

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T

export const press = (run: () => void) => ({
  onclick: () => run(),
  onkeydown: (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    run()
  },
})

const FINGER = 36
type At = { clientX?: number; clientY?: number; pointerType?: string; target?: EventTarget | null }
export function tip(at?: At, big = '', small: readonly string[] = []) {
  const box = $('tip')
  box.hidden = !at || !big
  if (!at || !big) return
  box.replaceChildren(el('b', { text: big }), ...small.filter(Boolean).map((line) => el('span', { text: line })))
  let { clientX: x, clientY: y } = at
  if (!x && !y) {
    const near = (at.target as Element).getBoundingClientRect()
    x = near.left + near.width / 2
    y = near.bottom
  }
  const size = box.getBoundingClientRect()
  box.style.left = `${Math.max(6, Math.min(innerWidth - size.width - 6, x! + 14))}px`
  const isUnder = at.pointerType === 'touch' ? y! - size.height - FINGER < 6 : y! + 18 + size.height <= innerHeight
  box.style.top = `${isUnder ? y! + (at.pointerType === 'touch' ? FINGER : 18) : y! - size.height - (at.pointerType === 'touch' ? FINGER : 10)}px`
}

export function hover(big: () => string, small: () => readonly string[] = () => []) {
  const show = (event: Event) => tip(event as unknown as At, big(), small())
  const hide = () => tip()
  return { onpointermove: show, onfocus: show, onpointerleave: hide, onblur: hide }
}

export function listenTips() {
  addEventListener('scroll', () => tip(), { capture: true, passive: true })
  let isFinger = false
  addEventListener('pointerdown', ({ pointerType }) => {
    isFinger = pointerType === 'touch'
    if (isFinger) tip()
  }, { capture: true, passive: true })
  addEventListener('click', () => { if (isFinger) tip() })
  addEventListener('pointermove', (event) => {
    const { clientX, clientY, pointerType, isTrusted, target } = event
    if (pointerType !== 'touch' || !isTrusted) return
    const under = document.elementFromPoint(clientX, clientY)?.closest('.hit')
    if (!under || under.contains(target as Node)) return
    event.stopPropagation()
    under.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY, pointerType }))
  }, { capture: true, passive: true })
}

let clock = 0
export function toast(text: string) {
  const box = $('toast')
  box.textContent = text
  box.hidden = false
  clearTimeout(clock)
  clock = window.setTimeout(() => { box.hidden = true }, 1800)
}

export function copy(text: string, done: string) {
  const say = () => toast(done)
  const byHand = () => {
    const area = el('textarea', { text, style: 'position:fixed;opacity:0' })
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
    say()
  }
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(say, byHand)
  else byHand()
}

export const HUE: Record<string, string> = { cn: '#AB3B3A', kr: '#00AA90', us: '#D19826', ru: '#8A6BBE' }
const COVERS = matchMedia('(max-width: 860px), (pointer: coarse) and (max-height: 500px)')
export const isPhone = () => COVERS.matches
export const wideEnough = 620
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
export const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
export const goTo = (node: Element, block: ScrollLogicalPosition = 'start') => node.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block })

export function aperture(x: number, y: number, r: number, counts: readonly number[], colour: string) {
  const [open, partly] = [counts[0], counts[1]]
  const all = open + partly + counts[2] || 1
  return sv('g', { 'pointer-events': 'none' },
    sv('circle', { cx: x, cy: y, r, fill: 'none', stroke: colour, 'stroke-width': 1 }),
    open + partly > 0 && sv('circle', { cx: x, cy: y, r: r * Math.sqrt((open + partly) / all), fill: colour, 'fill-opacity': 0.38 }),
    open > 0 && sv('circle', { cx: x, cy: y, r: r * Math.sqrt(open / all), fill: colour }))
}

export const SAMPLE = [[1, 0, 0], [0, 0.45, 0.55], [0, 0, 1]] as const
export const glyph = (access: number, colour = 'var(--lead)', size = 16) =>
  sv('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': 'true' }, aperture(8, 8, 6.5, SAMPLE[access], colour))

export function fit(canvas: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const size = canvas.getBoundingClientRect()
  const dense = Math.min(2, devicePixelRatio || 1)
  const [width, height] = [Math.round(size.width * dense), Math.round(size.height * dense)]
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  const pen = canvas.getContext('2d')!
  pen.setTransform(dense, 0, 0, dense, 0, 0)
  pen.clearRect(0, 0, size.width, size.height)
  return [pen, size.width, size.height]
}

export function hatch(pen: CanvasRenderingContext2D, kind: 1 | 2, colour: string) {
  const tile = el('canvas', { width: 5, height: 5 })
  const ink = tile.getContext('2d')!
  ink.strokeStyle = ink.fillStyle = colour
  if (kind === 1) {
    ink.lineWidth = 1.5
    ink.beginPath()
    for (const [a, b, c, d] of [[-1, 6, 6, -1], [-3.5, 3.5, 3.5, -3.5], [1.5, 8.5, 8.5, 1.5]] as const) {
      ink.moveTo(a, b)
      ink.lineTo(c, d)
    }
    ink.stroke()
  } else ink.fillRect(1, 1, 1.4, 1.4)
  return pen.createPattern(tile, 'repeat')!
}
