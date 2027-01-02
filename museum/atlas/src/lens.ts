import { EY, N, RY, ST, WAIT, X, relYear, sum } from './data.ts'
import { $, calm, css, fit, hatch, tip } from './dom.ts'
import { B, S, failed, same, set, yearOfDay, type Span } from './state.ts'
import { L, accessLines, files, year } from './words.ts'

const [FIRST, LAST] = [1940, 2027]
const [PALE, DEEP] = ['#A5DEE4', '#0B346E']
type Counts = Map<number, number[]>
type Shape = { x: (year: number) => number; top: number; bottom: number; width: number; height: number; edge: number }

export const closed: Counts = new Map()
export const released: Counts = new Map()
const pairs = new Map<number, number>()
const chosen = new Map<number, number>()
const at: { axis: 0 | 1; year: number; drag: Span | null; shape: Shape | null } = { axis: 0, year: 0, drag: null, shape: null }
const canvas = () => $<HTMLCanvasElement>('lensC')

const count = (counts: Counts, key: number, access: number) => {
  const now = counts.get(key) ?? [0, 0, 0]
  now[access]++
  counts.set(key, now)
}

export function gatherLens() {
  for (const map of [closed, released, pairs, chosen]) map.clear()
  const others = ~(B.e | B.r | B.w)
  for (let i = 0; i < N; i++) {
    if (WAIT[i] < 0 || failed[i] & others) continue
    const pair = EY[i] * 10000 + RY[i]
    if (!(failed[i] & (B.r | B.w))) count(closed, EY[i], ST[i])
    if (!(failed[i] & (B.e | B.w))) count(released, RY[i], ST[i])
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1)
    if (!failed[i]) chosen.set(pair, (chosen.get(pair) ?? 0) + 1)
  }
}

export function drawLens() {
  const [pen, width, height] = fit(canvas())
  if (!width) return
  const edge = 14
  const x = (y: number) => edge + ((y - FIRST) / (LAST - FIRST)) * (width - 2 * edge)
  const [top, bottom] = [height * 0.24, height * 0.74]
  const middle = (top + bottom) / 2
  at.shape = { x, top, bottom, width, height, edge }
  const most = Math.max(1, ...pairs.values())
  const isFiltered = !!(S.e || S.r || S.day >= 0 || S.w)
  const curve = (from: number, to: number) => {
    pen.beginPath()
    pen.moveTo(from, top + 20)
    pen.bezierCurveTo(from, middle, to, middle, to, bottom - 20)
    pen.stroke()
  }
  const line = (pair: number, n: number, colour: string, alpha: number) => {
    pen.globalAlpha = alpha
    pen.strokeStyle = colour
    pen.lineWidth = 0.5 + 4.5 * (n / most) ** 0.6
    curve(x(Math.floor(pair / 10000) + 0.5), x((pair % 10000) + 0.5))
  }
  const quiet = isFiltered || at.year > 0
  for (const [pair, n] of pairs) line(pair, n, PALE, (quiet ? 0.035 : 0.05) + (quiet ? 0.08 : 0.62) * (n / most) ** 0.62)
  if (isFiltered) for (const [pair, n] of chosen) line(pair, n, PALE, 0.35 + 0.6 * Math.sqrt(n / most))
  if (at.year) for (const [pair, n] of pairs) if ((at.axis ? pair % 10000 : Math.floor(pair / 10000)) === at.year) line(pair, n, '#fff', 0.55 + 0.45 * Math.sqrt(n / most))

  const [from, to] = [x(1965.5), x(1995.5)]
  Object.assign(pen, { globalAlpha: 1, strokeStyle: '#fff', lineWidth: 1.5 })
  pen.setLineDash([6, 5])
  curve(from, to)
  pen.setLineDash([])
  Object.assign(pen, { font: `600 13px ${css('--body')}`, fillStyle: DEEP, textAlign: 'center', textBaseline: 'middle' })
  const label = L(X.hero.y30)
  const wide = pen.measureText(label).width + 12
  pen.fillRect((from + to) / 2 - wide / 2, middle - 11, wide, 22)
  pen.fillStyle = '#fff'
  pen.fillText(label, (from + to) / 2, middle + 1)

  const paints = [PALE, hatch(pen, 1, PALE), hatch(pen, 2, PALE)]
  const bar = Math.max(2, (width - 2 * edge) / (LAST - FIRST) - 2)
  const bars = (counts: Counts, base: number, way: 1 | -1, room: number, axis: 0 | 1) => {
    const tallest = Math.max(1, ...[...counts.values()].map(sum))
    for (const [y, parts] of counts) {
      const left = x(y + 0.5) - bar / 2
      const inRange = axis ? (S.day >= 0 ? yearOfDay() === y : !S.r || (y >= S.r[0] && y <= S.r[1])) : !S.e || (y >= S.e[0] && y <= S.e[1])
      const isHere = at.year === y && at.axis === axis
      pen.globalAlpha = isHere ? 1 : inRange ? 0.95 : 0.3
      let done = 0
      parts.forEach((n, access) => {
        const size = (n / tallest) * room
        if (size <= 0) return
        pen.fillStyle = paints[access]
        pen.fillRect(left, way < 0 ? base - done - size : base + done, bar, Math.max(0.6, size))
        done += size
      })
      if (!isHere) continue
      Object.assign(pen, { strokeStyle: '#fff', lineWidth: 1.5 })
      pen.strokeRect(left - 1.5, way < 0 ? base - done - 1 : base - 1, bar + 3, done + 2)
    }
    pen.globalAlpha = 1
  }
  bars(closed, top - 2, -1, top - 42, 0)
  bars(released, bottom + 2, 1, height - bottom - 44, 1)

  Object.assign(pen, { strokeStyle: PALE, lineWidth: 1, fillStyle: '#fff', font: `12px ${css('--mono')}` })
  for (const [base, way] of [[top, 1], [bottom, -1]] as const) {
    pen.beginPath()
    pen.moveTo(edge, base)
    pen.lineTo(width - edge, base)
    for (let y = FIRST; y < LAST; y++) {
      pen.moveTo(x(y + 0.5), base)
      pen.lineTo(x(y + 0.5), base + way * (y % 10 === 0 ? 9 : y % 5 === 0 ? 6 : 3))
    }
    pen.stroke()
    for (let y = 1950; y < LAST; y += width < 620 ? 20 : 10) pen.fillText(String(y), x(y + 0.5), base + way * 17)
  }
  Object.assign(pen, { font: `600 14px ${css('--body')}`, textBaseline: 'alphabetic', textAlign: 'left' })
  pen.fillText(L(X.hero.top), edge, 16)
  pen.fillText(L(X.hero.bottom), edge, height - 8)
  if (!at.drag) return
  const [a, b] = [Math.min(...at.drag), Math.max(...at.drag) + 1]
  Object.assign(pen, { fillStyle: '#fff', globalAlpha: 0.16 })
  pen.fillRect(x(a), at.axis ? bottom : 0, x(b) - x(a), at.axis ? height - bottom : top)
  pen.globalAlpha = 1
}

function tell(where: { clientX: number; clientY: number; pointerType?: string }) {
  const counts = (at.axis ? released : closed).get(at.year) ?? [0, 0, 0]
  tip(where, files(sum(counts)), [`${L(at.axis ? X.hero.bottom : X.hero.top)} ${year(at.year)}`, ...accessLines(counts)])
}

function pick(a: number, b: number) {
  const span: Span = [Math.min(a, b), Math.max(a, b)]
  if (at.axis) set({ r: same(S.r, span) ? null : span, day: -1 })
  else set({ e: same(S.e, span) ? null : span })
}

const play = { clock: 0, years: [...new Set(relYear)].sort() }
export const isPlaying = () => play.clock > 0
export function stop() {
  clearTimeout(play.clock)
  play.clock = 0
}
export function start(after: () => void) {
  const first = play.years[0]
  const step = (n: number) => {
    set({ r: [first, play.years[n]], day: -1 })
    play.clock = n + 1 < play.years.length ? window.setTimeout(step, calm ? 900 : 420, n + 1) : 0
    after()
  }
  stop()
  step(0)
}

export function listenLens() {
  const box = canvas()
  const where = (event: PointerEvent): [number, 0 | 1] => {
    const size = box.getBoundingClientRect()
    const { edge, width, top, bottom } = at.shape!
    const y = Math.floor(FIRST + ((event.clientX - size.left - edge) / (width - 2 * edge)) * (LAST - FIRST))
    return [Math.max(FIRST, Math.min(LAST - 1, y)), event.clientY - size.top > (top + bottom) / 2 ? 1 : 0]
  }
  const leave = () => {
    at.year = 0
    drawLens()
    tip()
  }
  box.addEventListener('pointermove', (event) => {
    const [y, axis] = where(event)
    if (at.drag) at.drag[1] = y
    else at.axis = axis
    at.year = y
    drawLens()
    tell(event)
  })
  box.addEventListener('pointerdown', (event) => {
    const [y, axis] = where(event)
    Object.assign(at, { axis, year: y, drag: [y, y] })
    box.setPointerCapture(event.pointerId)
    drawLens()
    tell(event)
  })
  box.addEventListener('pointerup', () => {
    if (!at.drag) return
    const [a, b] = at.drag
    at.drag = null
    pick(a, b)
  })
  box.addEventListener('pointercancel', () => {
    at.drag = null
    leave()
  })
  box.addEventListener('pointerleave', () => { if (!at.drag) leave() })
  box.addEventListener('blur', leave)
  box.addEventListener('keydown', ({ key }) => {
    if (key === 'Enter' && at.year) pick(at.year, at.year)
  })
  box.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 }[event.key]
    if (step === undefined) return
    event.preventDefault()
    if (event.key === 'ArrowUp') at.axis = 0
    if (event.key === 'ArrowDown') at.axis = 1
    at.year = Math.max(1945, Math.min(LAST - 1, (at.year || (at.axis ? 2010 : 1970)) + step))
    drawLens()
    const size = box.getBoundingClientRect()
    const { x, top, bottom } = at.shape!
    tell({ clientX: size.left + x(at.year), clientY: size.top + (at.axis ? bottom - 60 : top) })
  })
}

