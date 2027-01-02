import { C, CF, CO, LAND, N, PER, PERIODS, ST, T, TH, X, sum } from './data.ts'
import { $, HUE, calm, css, fit, tip } from './dom.ts'
import { B, S, failed, set } from './state.ts'
import { L, accessLines, files, hueC, nameC } from './words.ts'

const R = Math.PI / 180
const TOKYO = [35.7, 139.7] as const
export const VIEWS: readonly (readonly [number, number])[] = [[127, 24], [22, 46], [32, 12], [-82, 10], [155, -18]]
type Mark = { x: number; y: number; r: number; country: number }
const globe: { lon: number; lat: number; hover: number; marks: Mark[]; drag: { x: number; y: number; lon: number; lat: number; far: number } | null } = { lon: 127, lat: 24, hover: -1, marks: [], drag: null }

export const ofCountry: number[][] = []
export const ofTheme: number[][] = []
export const inPeriod: number[][][] = []
export const cables = new Map<number, number>()
export const cable = (country: number, theme: number) => country * 64 + theme

export function gatherNet() {
  const empty = () => [0, 0, 0]
  ofCountry.splice(0, Infinity, ...C.map(empty))
  ofTheme.splice(0, Infinity, ...T.map(empty))
  inPeriod.splice(0, Infinity, ...T.map(() => PERIODS.map(empty)))
  cables.clear()
  for (let i = 0; i < N; i++) {
    const mask = failed[i]
    const access = ST[i]
    if (mask & ~(B.c | B.t | B.e)) continue
    if (!(mask & ~B.c)) for (let j = CO[i]; j < CO[i + 1]; j++) ofCountry[CF[j]][access]++
    const counts = { theme: !(mask & ~B.t), period: !(mask & ~(B.t | B.e)) && PER[i] >= 0, pair: !(mask & ~(B.c | B.t)) }
    for (let themes = TH[i], theme = 0; themes; themes >>>= 1, theme++) {
      if (!(themes & 1)) continue
      if (counts.theme) ofTheme[theme][access]++
      if (counts.period) inPeriod[theme][PER[i]][access]++
      if (counts.pair) for (let j = CO[i]; j < CO[i + 1]; j++) cables.set(cable(CF[j], theme), (cables.get(cable(CF[j], theme)) ?? 0) + 1)
    }
  }
}

const canvas = () => $<HTMLCanvasElement>('globeC')
type Vector = [number, number, number]
const vector = (lat: number, lon: number): Vector => [Math.cos(lat * R) * Math.cos(lon * R), Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R)]
const clamp = (value: number) => Math.max(-1, Math.min(1, value))

export function drawGlobe() {
  const [pen, width, height] = fit(canvas())
  if (!width) return
  const [r, cx, cy] = [width / 2 - 20, width / 2, height / 2]
  const [sin, cos] = [Math.sin(globe.lat * R), Math.cos(globe.lat * R)]
  const [lead, ink, paper] = [css('--lead'), css('--ink'), css('--paper')]
  const place = (lat: number, lon: number): Vector => {
    const [a, d] = [lat * R, (lon - globe.lon) * R]
    const flat = Math.cos(a)
    return [cx + r * flat * Math.sin(d), cy - r * (cos * Math.sin(a) - sin * flat * Math.cos(d)), sin * Math.sin(a) + cos * flat * Math.cos(d)]
  }
  const disc = (x: number, y: number, size: number) => {
    pen.beginPath()
    pen.arc(x, y, size, 0, 7)
  }
  const path = (point: (t: number) => Vector, from: number, to: number, step: number) => {
    let isOn = false
    for (let t = from; t <= to; t += step) {
      const [x, y, z] = point(t)
      if (z > 0) pen[isOn ? 'lineTo' : 'moveTo'](x, y)
      isOn = z > 0
    }
  }
  Object.assign(pen, { strokeStyle: lead, lineWidth: 1 })
  disc(cx, cy, r)
  pen.stroke()
  pen.beginPath()
  for (let angle = 0; angle < 360; angle += 5) {
    const [x, y] = [Math.cos(angle * R), Math.sin(angle * R)]
    const far = r + 4 + (angle % 30 === 0 ? 11 : angle % 10 === 0 ? 7 : 4)
    pen.moveTo(cx + (r + 4) * x, cy + (r + 4) * y)
    pen.lineTo(cx + far * x, cy + far * y)
  }
  pen.stroke()
  pen.globalAlpha = 0.28
  pen.beginPath()
  for (let lon = -180; lon < 180; lon += 20) path((t) => place(t, lon), -80, 80, 4)
  for (let lat = -60; lat <= 60; lat += 20) path((t) => place(lat, t), -180, 180, 4)
  pen.stroke()
  pen.fillStyle = lead
  for (let i = 0; i < LAND.length; i += 2) {
    const [x, y, z] = place(LAND[i] / 100, LAND[i + 1] / 100)
    if (z <= 0) continue
    const size = 0.9 + 1.1 * z
    pen.globalAlpha = 0.3 + 0.5 * z
    pen.fillRect(x - size / 2, y - size / 2, size, size)
  }

  const order = ofCountry.map((counts, country) => ({ n: sum(counts), country })).filter(({ n }) => n).sort((a, b) => b.n - a.n)
  const most = Math.max(1, order[0]?.n ?? 0)
  const lit = globe.hover >= 0 ? globe.hover : S.c
  const tokyo = vector(...TOKYO)
  const arc = (country: number, n: number) => {
    const there = vector(C[country].lat, C[country].lon)
    const angle = Math.acos(clamp(tokyo[0] * there[0] + tokyo[1] * there[1] + tokyo[2] * there[2]))
    if (!angle) return
    Object.assign(pen, { strokeStyle: hueC(country), globalAlpha: lit === country ? 0.95 : HUE[C[country].g] ? 0.7 : 0.28, lineWidth: 0.8 + 5 * Math.sqrt(n / most) })
    pen.beginPath()
    path((t) => {
      const [a, b] = [Math.sin((1 - t) * angle) / Math.sin(angle), Math.sin(t * angle) / Math.sin(angle)]
      const [x, y, z] = [0, 1, 2].map((k) => a * tokyo[k] + b * there[k])
      return place(Math.asin(clamp(z)) / R, Math.atan2(y, x) / R)
    }, 0, 1.0001, 0.02)
    pen.stroke()
  }
  const first = order.slice(0, 16)
  for (const { n, country } of first) if (lit < 0 || lit === country) arc(country, n)
  if (lit >= 0 && !first.some(({ country }) => country === lit)) arc(lit, sum(ofCountry[lit]))

  globe.marks = []
  for (const { n, country } of order) {
    const [x, y, z] = place(C[country].lat, C[country].lon)
    if (z <= 0.04) continue
    const size = 3 + 21 * Math.sqrt(n / most) * (width / 420)
    const counts = ofCountry[country]
    const colour = hueC(country)
    globe.marks.push({ x, y, r: size, country })
    Object.assign(pen, { fillStyle: paper, globalAlpha: 0.72 })
    disc(x, y, size)
    pen.fill()
    Object.assign(pen, { globalAlpha: 1, strokeStyle: colour, lineWidth: lit === country ? 2.5 : 1 })
    pen.stroke()
    Object.assign(pen, { fillStyle: colour, globalAlpha: 0.38 })
    disc(x, y, size * Math.sqrt((counts[0] + counts[1]) / n))
    pen.fill()
    pen.globalAlpha = 1
    if (!counts[0]) continue
    disc(x, y, size * Math.sqrt(counts[0] / n))
    pen.fill()
  }
  pen.globalAlpha = 1

  Object.assign(pen, { font: `600 13px ${css('--body')}`, textBaseline: 'middle', lineJoin: 'round' })
  const taken: [number, number, number, number][] = []
  const write = (text: string, x: number, y: number) => {
    Object.assign(pen, { lineWidth: 4, strokeStyle: paper, fillStyle: ink })
    pen.strokeText(text, x, y)
    pen.fillText(text, x, y)
  }
  const [tx, ty, tz] = place(...TOKYO)
  if (tz > 0) {
    Object.assign(pen, { strokeStyle: ink, lineWidth: 1.5 })
    pen.beginPath()
    pen.moveTo(tx - 9, ty)
    pen.lineTo(tx + 9, ty)
    pen.moveTo(tx, ty - 9)
    pen.lineTo(tx, ty + 9)
    pen.stroke()
    const name = L(X.net.tokyo)
    write(name, tx + 11, ty - 11)
    taken.push([tx + 11, ty - 20, tx + 11 + pen.measureText(name).width, ty - 2])
  }
  for (const { x, y, r: size, country } of [...globe.marks.slice(0, 9), ...globe.marks.filter((mark) => mark.country === lit)]) {
    const name = nameC(country)
    const wide = pen.measureText(name).width
    const left = x + size + 5 + wide > width ? x - size - 5 - wide : x + size + 5
    const box: [number, number, number, number] = [left, y - 9, left + wide, y + 9]
    if (country !== lit && taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue
    taken.push(box)
    write(name, left, y)
  }
}

export function spin(lon: number, lat: number) {
  if (calm) {
    Object.assign(globe, { lon, lat })
    return drawGlobe()
  }
  const [fromLon, fromLat] = [globe.lon, globe.lat]
  const turn = ((lon - fromLon + 540) % 360) - 180
  const began = performance.now()
  const step = (now: number) => {
    const part = Math.min(1, (now - began) / 550)
    const eased = 1 - (1 - part) ** 3
    Object.assign(globe, { lon: fromLon + turn * eased, lat: fromLat + (lat - fromLat) * eased })
    drawGlobe()
    if (part < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

export const face = (country: number) => spin(C[country].lon, Math.max(-50, Math.min(50, C[country].lat * 0.7)))
export function pickCountry(country: number) {
  set({ c: S.c === country ? -1 : country })
  if (S.c >= 0) face(country)
}

export function listenGlobe() {
  const box = canvas()
  const near = (event: PointerEvent) => {
    const size = box.getBoundingClientRect()
    const [x, y] = [event.clientX - size.left, event.clientY - size.top]
    let [best, least] = [-1, Infinity]
    for (const mark of globe.marks) {
      const gap = Math.hypot(mark.x - x, mark.y - y) - mark.r
      if (gap >= (event.pointerType === 'touch' ? 22 : 9) || gap + mark.r / 2 >= least) continue
      least = gap + mark.r / 2
      best = mark.country
    }
    return best
  }
  const turn = (lon: number, lat: number) => {
    Object.assign(globe, { lon, lat: Math.max(-80, Math.min(80, lat)) })
    drawGlobe()
  }
  box.addEventListener('pointerdown', (event) => {
    globe.drag = { x: event.clientX, y: event.clientY, lon: globe.lon, lat: globe.lat, far: 0 }
    box.setPointerCapture(event.pointerId)
  })
  box.addEventListener('pointermove', (event) => {
    const { drag } = globe
    if (drag) {
      const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
      drag.far = Math.max(drag.far, Math.hypot(dx, dy))
      if (drag.far > 4) {
        tip()
        return turn(drag.lon - dx * 0.35, drag.lat + dy * 0.35)
      }
    }
    const country = near(event)
    if (country !== globe.hover) {
      globe.hover = country
      drawGlobe()
    }
    if (country >= 0) tip(event, nameC(country), [files(sum(ofCountry[country])), ...accessLines(ofCountry[country])])
    else tip()
  })
  box.addEventListener('pointerup', (event) => {
    const { drag } = globe
    globe.drag = null
    const country = drag && drag.far <= 4 ? near(event) : -1
    if (country >= 0) pickCountry(country)
  })
  box.addEventListener('pointercancel', () => { globe.drag = null })
  box.addEventListener('pointerleave', () => {
    if (globe.hover >= 0) {
      globe.hover = -1
      drawGlobe()
    }
    tip()
  })
  box.addEventListener('keydown', (event) => {
    const by = ({ ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] } as Record<string, [number, number]>)[event.key]
    if (!by) return
    event.preventDefault()
    turn(globe.lon + by[0], globe.lat + by[1])
  })
}
