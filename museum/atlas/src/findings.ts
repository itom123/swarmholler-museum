import { A, FACTS, FL, H, N, PERIODS, REL, RY, SCANNED, ST, WAIT, X, byId, countryAt, hiddenAt, perRange, sum } from './data.ts'
import { $, HUE, SAMPLE, aperture, el, hover, sv, wideEnough } from './dom.ts'
import { openCard } from './card.ts'
import { DENSE, LEAD, hit, item, patterns, squeeze } from './figure.ts'
import * as narrow from './figures-narrow.ts'
import { S, go, only, same, set } from './state.ts'
import { L, accessLines, accessOf, code, files, fill, isEnglish, nameH, number, say, share, titleOf, years } from './words.ts'

const R = Math.PI / 180
const W = 760

function wait(W: number) {
  const tall = 230
  const counts = Array.from({ length: 83 }, () => [0, 0, 0])
  for (let i = 0; i < N; i++) if (WAIT[i] >= 0) counts[WAIT[i]][ST[i]]++
  const most = Math.max(...counts.map(sum))
  const x = (y: number) => 10 + (y * (W - 20)) / 83
  const bar = (W - 20) / 83 - 1.5
  const mark = (y: number, text: string, isRule: boolean) => [
    sv('line', { x1: x(y) + bar / 2, x2: x(y) + bar / 2, y1: isRule ? 8 : 0, y2: tall, stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-dasharray': isRule ? '6 4' : 'none', 'pointer-events': 'none' }),
    sv('text', { x: x(y) + (isRule ? -6 : 10), y: 18, 'font-size': 14, 'font-weight': 600, 'text-anchor': isRule ? 'end' : 'start', text }),
  ]
  return sv('svg', { viewBox: `0 0 ${W} ${tall + 34}` }, patterns(),
    ...counts.map((parts, y) => {
      const isOn = same(S.w, [y, y])
      let done = 0
      return sum(parts) > 0 && sv('g', { ...hit(`${years(y)} ${files(sum(parts))}`, false, () => set({ w: isOn ? null : [y, y] }), { tabindex: y % 5 ? -1 : 0 }), ...hover(() => files(sum(parts)), () => [`${L(X.card.wait)} ${years(y)}`, ...accessLines(parts)]) },
        sv('rect', { class: 'fr', x: x(y), y: 0, width: bar + 1.5, height: tall }),
        isOn && sv('rect', { x: x(y), y: 0, width: bar, height: tall, fill: 'var(--pick)' }),
        ...parts.map((n, access) => {
          const size = (n / most) * (tall - 24)
          done += size
          return size > 0 && sv('rect', { x: x(y), y: tall - done, width: bar, height: size, fill: DENSE[access] })
        }))
    }),
    sv('line', { x1: 10, x2: W - 10, y1: tall, y2: tall, stroke: LEAD }),
    ...[0, 10, 20, 30, 40, 50, 60, 70, 80].filter((y) => W > wideEnough || y % 20 === 0).flatMap((y) => [
      sv('line', { x1: x(y) + bar / 2, x2: x(y) + bar / 2, y1: tall, y2: tall + 6, stroke: LEAD }),
      sv('text', { x: y === 80 && W < wideEnough ? W : x(y) + bar / 2, y: tall + 22, 'font-size': 12.5, 'text-anchor': y === 80 && W < wideEnough ? 'end' : 'middle', text: isEnglish() && y < 80 ? y : years(y) }),
    ]),
    ...mark(30, L(X.hero.y30), true), ...mark(FACTS.wait_median, years(FACTS.wait_median), false))
}

function tracks(W: number) {
  const { year, before, after } = item('tracks')
  const step = W < wideEnough ? 9.6 : 12.2
  const [cols, across] = [Math.floor((W - 10) / step), W < wideEnough ? 7 : 14]
  const pitch = Math.min(51, W / 7)
  const large = Math.min(42, pitch - 6)
  const ofYear = Array.from({ length: N }, (_, i) => i).filter((i) => RY[i] === year)
  const regular = ofYear.filter((i) => !(FL[i] & SCANNED)).sort((a, b) => ST[a] - ST[b] || REL[a] - REL[b])
  const special = ofYear.filter((i) => FL[i] & SCANNED)
  const second = Math.ceil(regular.length / cols) * step + 62
  const label = (y: number, text: string) => sv('text', { x: 2, y, 'font-size': 14, 'font-weight': 600, text })
  const dot = (i: number, x: number, y: number, isLarge: boolean) => sv('g', { ...hit(titleOf(i), false, () => openCard(i), { tabindex: isLarge ? 0 : -1 }), ...hover(() => titleOf(i), () => [accessOf(i), A.releases[REL[i]]]) },
    sv('rect', { class: 'fr', x: x - step / 2, y: y - step / 2, width: step, height: step }),
    isLarge ? sv('rect', { x: x - large / 2, y: y - 24, width: large, height: 48, fill: ST[i] ? 'color-mix(in srgb,var(--lead) 62%,var(--paper))' : LEAD }) : aperture(x, y, step * 0.32, SAMPLE[ST[i]], LEAD))
  return sv('svg', { viewBox: `0 0 ${W < wideEnough ? W : cols * step + 10} ${second + 28 + Math.ceil(special.length / across) * 56}` },
    label(14, `${before}　${files(regular.length)}`),
    ...regular.map((i, at) => dot(i, 8 + (at % cols) * step, 32 + Math.floor(at / cols) * step, false)),
    label(second, `${after}　${files(special.length)}　${number(FACTS.newest_pages)} ${L(X.card.pages)}`),
    ...special.map((i, at) => dot(i, large / 2 + 3 + (at % across) * pitch, second + 38 + Math.floor(at / across) * 56, true)))
}

function topics() {
  const [row, left] = [46, 200]
  const room = W - left - 66
  return sv('svg', { viewBox: `0 0 ${W} ${FACTS.topics.length * row + 4}` }, patterns(),
    ...FACTS.topics.map(({ key, prefix, n, st, pct }, at) => {
      const [y, name, isOn] = [at * row, L(X.topics[key]), S.cls === prefix]
      let done = 0
      return sv('g', { ...hit(`${name} ${pct}%`, isOn, () => set({ cls: isOn ? '' : prefix })), ...hover(() => `${share(st[2], n)} ${L(X.status[2])}`, () => [`${name}　${files(n)}`, ...accessLines(st)]) },
        sv('rect', { class: 'fr', x: 0, y: y + 2, width: W, height: row - 4, rx: 2 }),
        sv('text', { x: 6, y: y + 28, 'font-size': 14, text: name }),
        ...st.map((count, access) => {
          const size = (count / n) * room
          done += size
          return size > 1 && sv('rect', { x: left + done - size, y: y + 12, width: size - 2, height: 22, fill: DENSE[access], stroke: LEAD, 'stroke-width': 0.8 })
        }),
        sv('text', { x: W - 8, y: y + 29, 'font-size': 17, 'font-weight': 600, 'text-anchor': 'end', text: `${pct}%` }))
    }))
}

function hidden() {
  const { up, down } = item('hidden')
  const [wide, per, size, base] = [W / H.length, 8, 5.2, 92]
  const rule = (y: number) => sv('line', { x1: 0, x2: W, y1: y, y2: y, stroke: LEAD, 'stroke-width': 1.5 })
  return sv('svg', { viewBox: `0 0 ${W} 380` }, rule(base + 12), rule(base + 42),
    sv('text', { x: 0, y: 12, 'font-size': 13, text: `▲ ${L(up)}` }), sv('text', { x: 0, y: 376, 'font-size': 13, text: `▼ ${L(down)}` }),
    ...FACTS.hidden.map(({ k, t: inTitle, s: inside }, at) => {
      const [x, which] = [at * wide, hiddenAt[k]]
      const isOn = S.hid === which
      const left = x + (wide - per * size) / 2
      const lines = isEnglish() ? L(X.short[k]).split(' ') : [L(X.short[k])]
      const text = (y: number, more: object) => sv('text', { x: x + wide / 2, y, 'text-anchor': 'middle', ...more })
      return sv('g', { ...hit(`${nameH(which)} ${inTitle} / ${inside}`, isOn, () => set({ hid: isOn ? -1 : which })), ...hover(() => nameH(which), () => [`${L(up)}  ${files(inTitle)}`, `${L(down)}  ${files(inside)}`]) },
        sv('rect', { class: 'fr', x: x + 1, y: 18, width: wide - 2, height: 344, rx: 2 }),
        ...lines.map((line, n) => text(base + (lines.length > 1 ? 25 + n * 12 : 31), { 'font-size': lines.length > 1 ? 11 : 12, text: line })),
        ...Array.from({ length: inTitle }, (_, n) => sv('rect', { x: left + (n % per) * size, y: base + 2 - Math.floor(n / per) * size, width: 4, height: 4, fill: isOn ? '#000' : LEAD })),
        ...Array.from({ length: inside }, (_, n) => sv('rect', { x: left + (n % per) * size + 0.5, y: base + 49 + Math.floor(n / per) * size, width: 3.2, height: 3.2, fill: 'none', stroke: isOn ? '#000' : LEAD, 'stroke-width': 0.9 })),
        text(base + 66 + Math.ceil(inside / per) * size, { 'font-size': 12.5, 'font-weight': 600, text: inside }))
    }))
}

function loop() {
  const { nodes, acts } = item('loop')
  const [cx, cy, rx, ry] = [380, 165, 190, 112]
  const on = (angle: number, more = 0): [number, number] => [cx + (rx + more) * Math.cos(angle * R), cy + (ry + more) * Math.sin(angle * R)]
  return sv('svg', { viewBox: `0 0 ${W} 330` },
    ...[0, 1, 2].map((k) => sv('ellipse', { cx, cy, rx: rx - k * 34, ry: ry - k * 20, fill: 'none', stroke: LEAD, 'stroke-width': k ? 0.7 : 2, 'stroke-dasharray': k ? '1 5' : 'none' })),
    ...Array.from({ length: 60 }, (_, k) => {
      const [[x1, y1], [x2, y2]] = [on(k * 6), on(k * 6, 7)]
      return sv('line', { x1, y1, x2, y2, stroke: LEAD, 'stroke-width': 0.8 })
    }),
    ...[225, 315, 405, 495].flatMap((angle, k) => {
      const [[x, y], isRight, text] = [on(angle), k === 1 || k === 2, fill(L(nodes[k]))]
      const [[px, py], half] = [on(angle + 45), (angle + 45) * R]
      return [
        sv('g', hit(text, false, () => go(acts[k])),
          sv('rect', { class: 'fr', x: isRight ? x - 22 : x - 226, y: y - 22, width: 248, height: 44, rx: 3 }),
          sv('circle', { cx: x, cy: y, r: 15, fill: 'var(--paper)', stroke: LEAD, 'stroke-width': 2 }), sv('circle', { cx: x, cy: y, r: 5 + 2 * k, fill: LEAD }),
          sv('text', { x: isRight ? x + 24 : x - 24, y: y + 5, 'font-size': 14, 'font-weight': 600, 'text-anchor': isRight ? 'start' : 'end', text })),
        sv('path', { d: 'M-7 -6 4 0 -7 6', fill: 'none', stroke: LEAD, 'stroke-width': 2.5, transform: `translate(${px} ${py}) rotate(${Math.atan2(ry * Math.cos(half), -rx * Math.sin(half)) / R})` }),
      ]
    }),
    sv('text', { x: cx, y: cy + 11, 'font-size': 32, 'font-weight': 600, 'text-anchor': 'middle', text: number(FACTS.jacar) }))
}

function y1995() {
  const { tokyo, seoul, missing, year } = item('y1995')
  const [axis, here, there] = [74, 430, 650]
  const place = (day: string) => 54 + ((Date.parse(day) - Date.UTC(year, 0, 1)) / 864e5 / 365) * 384
  const head = (x: number, text: string) => {
    const [city, ...day] = text.split(/[　,]\s*|\s(?=\d{4})/)
    return [sv('text', { x, y: 14, 'font-size': 14, 'font-weight': 600, 'text-anchor': 'middle', text: city }), sv('text', { x, y: 31, 'font-size': 12, 'text-anchor': 'middle', text: day.join(' ') })]
  }
  const upright = (x: number, stroke: string) => sv('line', { x1: x, x2: x, y1: 44, y2: 446, stroke })
  let last = -99
  return sv('svg', { viewBox: `0 0 ${W} 452` }, ...head(here, L(tokyo)), ...head(there, L(seoul)), upright(axis, LEAD), upright(here, 'var(--rule)'), upright(there, 'var(--rule)'),
    ...Array.from({ length: 12 }, (_, m) => place(`${year}-${String(m + 1).padStart(2, '0')}-01`)).map((y) => sv('line', { x1: axis - 7, x2: axis, y1: y, y2: y, stroke: LEAD })),
    ...X.events.map(({ d, m, n, j, k, hot, s, go: aim }) => {
      const from = place(d)
      const y = Math.max(from, last + 30)
      last = y
      const colour = hot ? 'var(--cn)' : LEAD
      const day = new Date(`${d}T12:00Z`).toLocaleDateString(code(), m ? { month: 'short' } : { month: 'short', day: 'numeric' })
      const box = (x: number, fillIn: string, more = {}) => sv('rect', { x: x - 15, y: y - 9, width: 30, height: 18, fill: fillIn, ...more })
      const city = L(tokyo).split(/[　,]/)[0]
      return sv('g', { ...hit(`${day} ${L(n)}`, false, () => go(aim)), ...hover(() => L(n), () => [`${city}: ${j ? titleOf(byId.get(j)!) : L(missing)}`, s === undefined ? '' : X.sources[s][0]]) },
        sv('rect', { class: 'fr', x: axis + 4, y: y - 14, width: 680, height: 28, rx: 2 }),
        sv('path', { d: `M${axis} ${from}L${axis + 14} ${y}H${axis + 20}`, fill: 'none', stroke: colour }),
        sv('text', { x: axis - 12, y: y + 4, 'font-size': 11.5, 'text-anchor': 'end', text: day }),
        sv('text', { x: axis + 26, y: y + 5, 'font-size': 14, 'font-weight': hot ? 600 : 400, text: L(n) }),
        j && box(here, LEAD),
        !j && !!hot && box(here, 'var(--paper)', { stroke: colour, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }),
        !j && !!hot && sv('text', { x: here + 22, y: y + 5, 'font-size': 12.5, text: L(missing) }),
        !!k && box(there, 'var(--kr)'))
    }))
}

function partners(W: number) {
  const shares = FACTS.partner_years
  const [tall, most] = [260, 12]
  const isNarrow = W < wideEnough
  const x = (at: number) => (isNarrow ? 36 + (at * (W - 36 - 124)) / 9 : 46 + at * 62)
  const y = (value: number) => 14 + (1 - value / most) * (tall - 14)
  const groups = (['us', 'cn', 'kr', 'ru'] as const).map((key) => ({ key, name: L(X.key.use[key]), values: shares[key].map((n, at) => (100 * n) / shares.total[at]) }))
  const labelAt = new Map<string, number>()
  let last = -99
  for (const { key, values } of groups.toSorted((a, b) => b.values[9] - a.values[9])) {
    last = Math.max(y(values[9]), last + 19)
    labelAt.set(key, last)
  }
  return sv('svg', { viewBox: `0 0 ${W} ${tall + 32}` },
    ...[0, 4, 8, 12].flatMap((v) => [sv('line', { x1: isNarrow ? 30 : 40, x2: x(9) + 14, y1: y(v), y2: y(v), stroke: 'var(--rule)' }), sv('text', { x: isNarrow ? 26 : 34, y: y(v) + 4, 'font-size': 12, 'text-anchor': 'end', text: `${v}%` })]),
    ...PERIODS.map((text, at) => (!isNarrow || at % 3 === 0) && sv('text', { x: x(at), y: tall + 20, 'font-size': 11.5, 'text-anchor': 'middle', text: isNarrow ? String(perRange(at)[0]) : text, style: 'font-family:var(--mono)' })),
    ...groups.flatMap(({ key, name, values }) => [
      sv('polyline', { points: values.map((value, at) => `${x(at)},${y(value).toFixed(1)}`).join(' '), fill: 'none', stroke: HUE[key], 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
      sv('text', { x: x(9) + (isNarrow ? 14 : 20), y: labelAt.get(key)! + 5, 'font-size': isNarrow ? 12.5 : 13.5, 'font-weight': 600, 'data-room': isNarrow ? 108 : null, text: name }),
      ...values.map((value, at) => sv('g', { ...hit(`${name} ${PERIODS[at]} ${value.toFixed(1)}%`, false, () => only({ c: countryAt[key], e: perRange(at) }, 'db')), ...hover(() => share(shares[key][at], shares.total[at]), () => [`${name}  ${PERIODS[at]}`, `${number(shares[key][at])} / ${number(shares.total[at])}`]) },
        sv('circle', { cx: x(at), cy: y(value), r: 12, fill: 'transparent' }), sv('circle', { cx: x(at), cy: y(value), r: 5, fill: HUE[key], stroke: 'var(--paper)', 'stroke-width': 2 }))),
    ]))
}

const FIGURES: Record<string, (wide: number) => SVGSVGElement> = { wait, tracks, topics, hidden, loop, y1995, partners }
const NARROW: typeof FIGURES = { ...FIGURES, topics: narrow.topics, hidden: narrow.hidden, loop: narrow.loop, y1995: narrow.y1995 }
let drawn = ''
export const forgetFindings = () => { drawn = '' }

export function drawFindings() {
  const wide = $('finds').clientWidth
  const figures = wide < wideEnough ? NARROW : FIGURES
  const across = figures === NARROW ? Math.max(300, wide) : W
  const now = [S.lang, S.cls, S.hid, S.w, across].join('|')
  if (now === drawn) return
  drawn = now
  const active = document.activeElement
  const figure = active?.closest<HTMLElement>('.find')
  const at = figure ? [...figure.querySelectorAll('.hit')].indexOf(active!) : -1
  $('finds').replaceChildren(...X.find.items.map((one) => el('article', { class: 'find', 'data-k': one.k },
    el('div', { class: 'figw' }, figures[one.k](across)),
    el('div', {}, el('h3', { text: say(one.t) }), el('p', { text: say(one.b) }), el('button', { class: 'btn', type: 'button', text: say(one.a), onclick: () => go(one.go) })))))
  if (figures === NARROW) document.querySelectorAll<SVGSVGElement>('.figw > svg').forEach(squeeze)
  if (figure && at >= 0) document.querySelector(`.find[data-k=${figure.dataset.k}]`)?.querySelectorAll<SVGElement>('.hit')[at]?.focus({ preventScroll: true })
}
