import { C, PERIODS, T, X, perRange, sum } from './data.ts'
import { $, HUE, aperture, el, glyph, hover, press, sv, tip, wideEnough } from './dom.ts'
import { halves, squeeze } from './figure.ts'
import { VIEWS, cables, drawGlobe, inPeriod, ofCountry, ofTheme, pickCountry, spin } from './globe.ts'
import { closed, drawLens, released } from './lens.ts'
import { S, same, set, toggleAccess } from './state.ts'
import { L, accessLines, files, fill, nameC, nameT, number } from './words.ts'

const TOP = 34
const USUAL = { wide: 980, row: 27, left: 168, right: 420, bend: 120, label: 434, end: 652, dot: 632, grid: 652, under: 0, cell: 27, step: 32, font: 13 }
function shapeFor(wide: number): typeof USUAL {
  const [left, right] = [Math.round(wide * 0.34), Math.round(wide * 0.58)]
  return { wide, row: 32, left, right, bend: (right - left) / 2, label: right + 6, end: wide, dot: wide - 12, grid: left, under: TOP + T.length * 32 + 24, cell: 28, step: (wide - left) / 10, font: 12 }
}
const INK = 'var(--ink)'
const isPeriod = (at: number) => !!S.e && S.e[0] === 1945 + at * 5

export function drawNet() {
  const svg = $<SVGSVGElement>('patch')
  const isNarrow = innerWidth <= wideEnough
  const G = isNarrow ? shapeFor($('net').querySelector('.sec-head')!.clientWidth) : USUAL
  const foot = TOP + T.length * G.row + 8
  const tall = isNarrow ? G.under + TOP + T.length * G.cell + 8 : foot
  svg.setAttribute('viewBox', `0 0 ${G.wide} ${tall}`)
  const words = (x: number, y: number, text: string, room: number, more = {}) => {
    const lines = isNarrow && text.length * 6.8 > room ? halves(text) : [text]
    return lines.map((line, at) => sv('text', { x, y: y + 4.5 + (at - (lines.length - 1) / 2) * 13, 'font-size': lines.length > 1 ? 11.5 : G.font, 'data-room': isNarrow ? room : null, text: line, ...more }))
  }
  const button = (name: string, isOn: boolean, run: () => void, more = {}) => ({ class: `hit${isOn ? ' sel' : ''}`, tabindex: 0, role: 'button', 'aria-label': name, 'aria-pressed': String(isOn), ...press(run), ...more })
  const head = (x: number, text: string, anchor = 'start') => sv('text', { x, y: 18, 'font-size': 13, 'data-room': isNarrow ? G.left - 4 : null, 'font-weight': 600, 'text-anchor': anchor, text, style: 'fill:var(--lead)' })

  let countries = ofCountry.map((counts, at) => ({ n: sum(counts), at })).filter(({ n }) => n).sort((a, b) => b.n - a.n).slice(0, T.length).map(({ at }) => at)
  if (S.c >= 0 && !countries.includes(S.c)) countries = [...countries.slice(0, T.length - 1), S.c]
  const middle = (at: number) => TOP + at * G.row + G.row / 2
  const cellAt = (at: number) => G.under + TOP + at * G.cell + G.cell / 2
  const rowOf = new Map(countries.map((country, at) => [country, middle(at)]))

  const pairs = [...cables].map(([key, n]) => ({ country: key >> 6, theme: key & 63, n }))
    .filter(({ country, theme }) => rowOf.has(country) && (S.c < 0 || country === S.c) && (S.t < 0 || theme === S.t))
    .sort((a, b) => b.n - a.n).slice(0, 110)
  const mostPair = Math.max(1, ...pairs.map(({ n }) => n))
  const wires = sv('g', {}, ...pairs.reverse().map(({ country, theme, n }) => {
    const [from, to, hue] = [rowOf.get(country)!, middle(theme), HUE[C[country].g]]
    return sv('path', {
      class: 'cable', 'data-c': country, 'data-t': theme, d: `M${G.left} ${from}C${G.left + G.bend} ${from} ${G.right - G.bend} ${to} ${G.right} ${to}`,
      stroke: hue ?? 'var(--soft)', 'stroke-width': (0.7 + 9 * Math.sqrt(n / mostPair)).toFixed(1), 'stroke-opacity': hue ? 0.6 : 0.26,
      onclick: () => set({ c: country, t: theme }), ...hover(() => files(n), () => [fill(L(X.net.pair), { a: nameC(country), b: nameT(theme) })]),
    })
  }))
  const light = (key: 'c' | 't', value?: number) => wires.querySelectorAll<SVGPathElement>('.cable').forEach((wire) => { wire.style.strokeOpacity = value === undefined ? '' : Number(wire.dataset[key]) === value ? '.95' : '.05' })
  const lit = (key: 'c' | 't', value: number) => ({ onpointerenter: () => light(key, value), onpointerleave: () => { light(key); tip() } })

  const mostCountry = Math.max(1, ...countries.map((at) => sum(ofCountry[at])))
  const mostTheme = Math.max(1, ...ofTheme.map(sum))
  const mostCell = Math.max(1, ...inPeriod.flat().map(sum))
  svg.replaceChildren(...[
    head(G.left - (isNarrow ? 4 : 14), L(X.net.country), 'end'), head(G.label, L(X.net.theme)), !isNarrow && head(G.dot, L(X.net.total), 'middle'),
    ...PERIODS.map((name, at) => sv('g', button(name, isPeriod(at), () => set({ e: same(S.e, perRange(at)) ? null : perRange(at) })),
      sv('rect', { class: 'fr', x: G.grid + at * G.step + 1, y: G.under + (isNarrow ? 2 : 4), width: G.step - 2, height: isNarrow ? 28 : 22, rx: 2 }),
      sv('text', { x: G.grid + (at + 0.5) * G.step + (at === 9 && !isNarrow ? 4 : 0), y: G.under + 19, 'font-size': 11, 'text-anchor': 'middle', 'data-room': isNarrow ? G.step - 3 : null, text: `${isNarrow ? `’${45 + at * 5}` : 1945 + at * 5}${at === 9 ? '–' : ''}`, style: 'font-family:var(--mono)' }))),
    !isNarrow && sv('line', { x1: G.grid - 2, x2: G.grid - 2, y1: 6, y2: tall - 8, stroke: 'var(--lead)' }),
    wires,
    ...countries.map((at) => {
      const [y, n] = [rowOf.get(at)!, sum(ofCountry[at])]
      return sv('g', { ...button(`${nameC(at)} ${files(n)}`, S.c === at, () => pickCountry(at)), ...hover(() => files(n), () => [nameC(at), ...accessLines(ofCountry[at])]), ...lit('c', at) },
        sv('rect', { class: 'fr', x: 1, y: y - G.row / 2 + 1, width: G.left - 1, height: G.row - 2, rx: 2 }),
        ...words(G.left - 27, y, nameC(at), G.left - 30, { 'text-anchor': 'end' }),
        aperture(G.left - 10, y, 3 + 9 * Math.sqrt(n / mostCountry), ofCountry[at], S.c === at ? '#000' : HUE[C[at].g] ?? INK))
    }),
    ...T.flatMap((_, at) => {
      const [y, n, under] = [middle(at), sum(ofTheme[at]), isNarrow ? cellAt(at) + G.cell / 2 : middle(at) + G.row / 2]
      return [
        sv('g', { ...button(`${nameT(at)} ${files(n)}`, S.t === at, () => set({ t: S.t === at ? -1 : at }), n ? {} : { opacity: 0.35 }), ...hover(() => files(n), () => [nameT(at), ...accessLines(ofTheme[at])]), ...lit('t', at) },
          sv('rect', { class: 'fr', x: G.right + 1, y: y - G.row / 2 + 1, width: isNarrow ? G.end - G.right - 2 : G.end - G.right - 46, height: G.row - 2, rx: 2 }),
          ...words(G.label, y, nameT(at), G.dot - 12 - G.label),
          aperture(G.dot, y, 2 + 9 * Math.sqrt(n / mostTheme), ofTheme[at], S.t === at ? '#000' : 'var(--lead)')),
        isNarrow && sv('g', { ...button(nameT(at), false, () => set({ t: S.t === at ? -1 : at }), n ? {} : { opacity: 0.35 }), tabindex: -1, 'aria-hidden': 'true' },
          sv('rect', { class: 'fr', x: 0, y: cellAt(at) - G.cell / 2 + 1, width: G.grid - 2, height: G.cell - 2, rx: 2 }), ...words(0, cellAt(at), nameT(at), G.grid - 4)),
        sv('line', { x1: isNarrow ? 0 : G.right, x2: isNarrow ? G.wide : G.wide - 6, y1: under, y2: under, stroke: 'var(--rule)' }),
      ]
    }),
    ...inPeriod.flatMap((row, theme) => row.flatMap((counts, at) => {
      const n = sum(counts)
      if (!n) return []
      const [x, y, isOn] = [G.grid + (at + 0.5) * G.step, isNarrow ? cellAt(theme) : middle(theme), S.t === theme && isPeriod(at)]
      return sv('g', { ...button(`${nameT(theme)} ${PERIODS[at]} ${files(n)}`, isOn, () => set(isOn ? { t: -1, e: null } : { t: theme, e: perRange(at) })), tabindex: -1, ...hover(() => files(n), () => [fill(L(X.net.when), { a: nameT(theme), b: PERIODS[at] }), ...accessLines(counts)]) },
        sv('rect', { class: 'fr', x: x - G.step / 2 + 1, y: y - G.cell / 2 + 1, width: G.step - 2, height: G.cell - 2, rx: 2 }),
        aperture(x, y, 1.2 + (isNarrow ? 9 : 11) * Math.sqrt(n / mostCell), counts, isOn ? '#000' : 'var(--lead)'))
    })),
  ].filter((part) => part !== false))
  squeeze(svg)
}

export function drawSide() {
  $('regions').replaceChildren(...X.net.regions.map((name, at) => el('button', { class: 'btn', type: 'button', text: L(name), onclick: () => spin(...VIEWS[at]) })))
  $('legend').replaceChildren(...[0, 1, 2].map((at) => el('button', { type: 'button', 'aria-pressed': String(!!((S.st >> at) & 1)), onclick: () => toggleAccess(at) },
    glyph(at, 'var(--lead)', 24), el('div', {}, el('b', { text: L(X.status[at]) }), el('span', { text: L(X.statusNote[at]) })))))
  $('globeC').setAttribute('aria-label', L(X.net.globe))
  $('lensC').setAttribute('aria-label', L(X.hero.canvas))
}

const table = (head: string[], rows: (string | number)[][]) => el('table', {},
  el('thead', {}, el('tr', {}, ...head.map((text) => el('th', { scope: 'col', text })))),
  el('tbody', {}, ...rows.map(([first, ...rest]) => el('tr', {}, el('th', { scope: 'row', text: first }), ...rest.map((value) => el('td', { text: typeof value === 'number' ? number(value) : value }))))))

export function drawTables() {
  const access = X.status.map(L)
  for (const button of document.querySelectorAll<HTMLButtonElement>('.swap')) {
    const key = button.dataset.swap!
    const isOn = !!S.swap[key]
    button.textContent = L(isOn ? X.ui.asChart : X.ui.asTable)
    button.setAttribute('aria-pressed', String(isOn))
    $(`${key}T`).hidden = !isOn
    document.querySelector<HTMLElement>(key === 'lens' ? '.lens-wrap' : '#netV')!.hidden = isOn
  }
  if (S.swap.lens) {
    const of = (counts: Map<number, number[]>, y: number) => counts.get(y) ?? [0, 0, 0]
    const all = [...new Set([...closed.keys(), ...released.keys()])].sort()
    $('lensT').replaceChildren(table([L(X.ui.year) || 'Year', L(X.hero.top), ...access, L(X.hero.bottom), ...access], all.map((y) => [String(y), sum(of(closed, y)), ...of(closed, y), sum(of(released, y)), ...of(released, y)])))
  }
  if (S.swap.net) {
    const countries = ofCountry.map((counts, at) => ({ counts, at, n: sum(counts) })).filter(({ n }) => n).sort((a, b) => b.n - a.n)
    $('netT').replaceChildren(
      table([L(X.net.theme), L(X.ui.files), ...access, ...PERIODS], T.map((_, at) => [nameT(at), sum(ofTheme[at]), ...ofTheme[at], ...inPeriod[at].map(sum)])),
      table([L(X.net.country), L(X.ui.files), ...access], countries.map(({ counts, at, n }) => [nameC(at), n, ...counts])))
  }
}

export function listenTables() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('.swap')) {
    button.addEventListener('click', () => {
      S.swap[button.dataset.swap!] = !S.swap[button.dataset.swap!]
      drawTables()
      drawLens()
      drawGlobe()
    })
  }
}
