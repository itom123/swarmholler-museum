import { FACTS, X, byId, hiddenAt } from './data.ts'
import { hover, sv } from './dom.ts'
import { DENSE, LEAD, halves, hit, item, patterns } from './figure.ts'
import { S, go, set } from './state.ts'
import { L, accessLines, code, files, fill, nameH, number, share, titleOf } from './words.ts'

const R = Math.PI / 180

export function topics(W: number) {
  const row = 62
  return sv('svg', { viewBox: `0 0 ${W} ${FACTS.topics.length * row}` }, patterns(),
    ...FACTS.topics.map(({ key, prefix, n, st, pct }, at) => {
      const [y, name, isOn] = [at * row, L(X.topics[key]), S.cls === prefix]
      let done = 0
      return sv('g', { ...hit(`${name} ${pct}%`, isOn, () => set({ cls: isOn ? '' : prefix })), ...hover(() => `${share(st[2], n)} ${L(X.status[2])}`, () => [`${name}　${files(n)}`, ...accessLines(st)]) },
        sv('rect', { class: 'fr', x: 0, y: y + 1, width: W, height: row - 4, rx: 2 }),
        sv('text', { x: 4, y: y + 21, 'font-size': 14, text: name }),
        sv('text', { x: W - 4, y: y + 21, 'font-size': 16, 'font-weight': 600, 'text-anchor': 'end', text: `${pct}%` }),
        ...st.map((count, access) => {
          const size = (count / n) * (W - 8)
          done += size
          return size > 1 && sv('rect', { x: 4 + done - size, y: y + 31, width: Math.max(1, size - 2), height: 20, fill: DENSE[access], stroke: LEAD, 'stroke-width': 0.8 })
        }))
    }))
}

export function hidden(W: number) {
  const { up, down } = item('hidden')
  const size = 5.2
  const per = Math.floor((W - 8) / size)
  let y = 46
  const groups = FACTS.hidden.map(({ k, t: inTitle, s: inside }) => {
    const [which, top] = [hiddenAt[k], y]
    const isOn = S.hid === which
    const [first, second] = [Math.ceil(inTitle / per), Math.ceil(inside / per)]
    const under = top + 30 + first * size + (first ? 5 : 0)
    const tall = Math.max(46, under - top + second * size + 8)
    y += tall + 4
    return sv('g', { ...hit(`${nameH(which)} ${inTitle} / ${inside}`, isOn, () => set({ hid: isOn ? -1 : which })), ...hover(() => nameH(which), () => [`${L(up)}  ${files(inTitle)}`, `${L(down)}  ${files(inside)}`]) },
      sv('rect', { class: 'fr', x: 0, y: top, width: W, height: tall, rx: 2 }),
      sv('text', { x: 4, y: top + 20, 'font-size': 14, text: L(X.short[k]) }),
      sv('text', { x: W - 4, y: top + 20, 'font-size': 13, 'font-weight': 600, 'text-anchor': 'end', text: `${inTitle} / ${inside}` }),
      ...Array.from({ length: inTitle }, (_, n) => sv('rect', { x: 4 + (n % per) * size, y: top + 30 + Math.floor(n / per) * size, width: 4, height: 4, fill: isOn ? '#000' : LEAD })),
      ...Array.from({ length: inside }, (_, n) => sv('rect', { x: 4.5 + (n % per) * size, y: under + Math.floor(n / per) * size, width: 3.2, height: 3.2, fill: 'none', stroke: isOn ? '#000' : LEAD, 'stroke-width': 0.9 })))
  })
  const key = (x: number, text: string, more: object) => [sv('rect', { x, y: 11, width: 9, height: 9, ...more }), sv('text', { x: x + 16, y: 20, 'font-size': 13, text })]
  return sv('svg', { viewBox: `0 0 ${W} ${y}` }, ...key(4, L(up), { fill: LEAD }), ...key(W / 2, L(down), { fill: 'none', stroke: LEAD, 'stroke-width': 1.5 }),
    sv('line', { x1: 0, x2: W, y1: 34, y2: 34, stroke: LEAD, 'stroke-width': 1.5 }), ...groups)
}

function twoLines(text: string): string[] {
  const dated = /^(\d{4}[年년]?)[:：]?\s*(.+)$/.exec(text)
  if (dated) return dated.slice(1)
  return text.length < 14 ? [text] : halves(text)
}

export function loop(W: number) {
  const { nodes, acts } = item('loop')
  const [cx, cy, rx, ry] = [W / 2, 146, W * 0.34, 74]
  const on = (angle: number, more = 0): [number, number] => [cx + (rx + more) * Math.cos(angle * R), cy + (ry + more) * Math.sin(angle * R)]
  return sv('svg', { viewBox: `0 0 ${W} 292` },
    ...[0, 1, 2].map((k) => sv('ellipse', { cx, cy, rx: rx - k * 20, ry: ry - k * 14, fill: 'none', stroke: LEAD, 'stroke-width': k ? 0.7 : 2, 'stroke-dasharray': k ? '1 5' : 'none' })),
    ...[225, 315, 405, 495].flatMap((angle, k) => {
      const [[x, y], isTop, text] = [on(angle), k < 2, fill(L(nodes[k]))]
      const [[px, py], half] = [on(angle + 45), (angle + 45) * R]
      const lines = twoLines(text)
      const [left, wide] = [k === 1 || k === 2 ? W / 2 + 2 : 0, W / 2 - 2]
      return [
        sv('g', hit(text, false, () => go(acts[k])),
          sv('rect', { class: 'fr', x: left, y: isTop ? y - 72 : y - 20, width: wide, height: 92, rx: 3 }),
          sv('circle', { cx: x, cy: y, r: 14, fill: 'var(--paper)', stroke: LEAD, 'stroke-width': 2 }), sv('circle', { cx: x, cy: y, r: 5 + 2 * k, fill: LEAD }),
          ...lines.map((line, n) => sv('text', { x: left + wide / 2, y: isTop ? y - 26 - (lines.length - 1 - n) * 18 : y + 36 + n * 18, 'font-size': 14, 'font-weight': n && lines.length > 1 ? 400 : 600, 'text-anchor': 'middle', 'data-room': wide - 4, text: line }))),
        sv('path', { d: 'M-7 -6 4 0 -7 6', fill: 'none', stroke: LEAD, 'stroke-width': 2.5, transform: `translate(${px} ${py}) rotate(${Math.atan2(ry * Math.cos(half), -rx * Math.sin(half)) / R})` }),
      ]
    }),
    sv('text', { x: cx, y: cy + 10, 'font-size': 28, 'font-weight': 600, 'text-anchor': 'middle', text: number(FACTS.jacar) }))
}

export function y1995(W: number) {
  const { tokyo, seoul, missing } = item('y1995')
  const [axis, here, there, text, row] = [52, 78, 112, 138, 46]
  const cityOf = (name: string) => name.split(/[　,]\s*|\s(?=\d{4})/)[0]
  const head = (x: number, name: string, fillIn: string, more = {}) => [sv('rect', { x, y: 8, width: 22, height: 14, fill: fillIn, ...more }), sv('text', { x: x + 30, y: 20, 'font-size': 13, 'data-room': W / 3 - 36, text: name })]
  return sv('svg', { viewBox: `0 0 ${W} ${40 + X.events.length * row}` },
    ...head(4, cityOf(L(tokyo)), LEAD), ...head(4 + W / 3, cityOf(L(seoul)), 'var(--kr)'), ...head(4 + (W * 2) / 3, L(missing), 'var(--paper)', { stroke: 'var(--cn)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }),
    sv('line', { x1: axis, x2: axis, y1: 36, y2: 36 + X.events.length * row, stroke: LEAD }),
    ...X.events.map(({ d, m, n, j, k, hot, s, go: aim }, at) => {
      const y = 36 + (at + 0.5) * row
      const colour = hot ? 'var(--cn)' : LEAD
      const day = new Date(`${d}T12:00Z`).toLocaleDateString(code(), m ? { month: 'short' } : { month: 'short', day: 'numeric' })
      const box = (x: number, fillIn: string, more = {}) => sv('rect', { x: x - 13, y: y - 8, width: 26, height: 16, fill: fillIn, ...more })
      const lines = L(n).length * 7.2 > W - text ? halves(L(n)) : [L(n)]
      return sv('g', { ...hit(`${day} ${L(n)}`, false, () => go(aim)), ...hover(() => L(n), () => [`${cityOf(L(tokyo))}: ${j ? titleOf(byId.get(j)!) : L(missing)}`, s === undefined ? '' : X.sources[s][0]]) },
        sv('rect', { class: 'fr', x: 0, y: y - row / 2 + 1, width: W, height: row - 2, rx: 2 }),
        sv('line', { x1: axis - 5, x2: axis + 5, y1: y, y2: y, stroke: colour }),
        sv('text', { x: axis - 9, y: y + 4, 'font-size': 11, 'text-anchor': 'end', 'data-room': axis - 11, text: day }),
        ...lines.map((line, to) => sv('text', { x: text, y: y + 5 + (to - (lines.length - 1) / 2) * 17, 'font-size': 13.5, 'font-weight': hot ? 600 : 400, 'data-room': W - text, text: line })),
        j && box(here, LEAD),
        !j && !!hot && box(here, 'var(--paper)', { stroke: colour, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }),
        !!k && box(there, 'var(--kr)'))
    }))
}
