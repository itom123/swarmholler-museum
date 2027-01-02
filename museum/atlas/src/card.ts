import { A, BUN, C, CF, CLS, CO, END, EY, FL, N, OFF, REL, SCAN, SCANNED, START, T, TH, TITLE, WAIT, X, about, base, idOf, late, pagesOf, rowC, rowT } from './data.ts'
import { $, HUE, copy, el, isPhone, sv } from './dom.ts'
import { spin } from './globe.ts'
import { clearRows, ruler } from './grid.ts'
import { openReader } from './reader.ts'
import { drawShelf } from './shelf.ts'
import { S, back, found, save, set } from './state.ts'
import { L, accessOf, code, hueOf, month, nameC, nameT, number, translated } from './words.ts'

const BARS = '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232'.match(/.{6}/g)!
const END_BAR = '2331112'
const SAMPLES = 6
const R = Math.PI / 180

function barcode(text: string) {
  const codes = [104, ...[...text].map((letter) => letter.charCodeAt(0) - 32)]
  codes.push(codes.reduce((all, value, at) => all + value * (at || 1), 0) % 103)
  let [x, d] = [10, '']
  for (const widths of [...codes.map((value) => BARS[value]), END_BAR]) {
    for (let at = 0; at < widths.length; at++) {
      const wide = Number(widths[at])
      if (at % 2 === 0) d += `M${x} 0h${wide}v40h-${wide}z`
      x += wide
    }
  }
  return sv('svg', { class: 'bars', viewBox: `0 0 ${x + 10} 40`, preserveAspectRatio: 'none', role: 'img', 'aria-label': text }, sv('path', { d, fill: '#000' }))
}

function dial(wait: number) {
  const on = (y: number, r: number) => {
    const angle = (-220 + (y / 80) * 260) * R
    return [52 + r * Math.cos(angle), 52 + r * Math.sin(angle)]
  }
  const line = (y: number, from: number, to: number, more: object) => {
    const [[x1, y1], [x2, y2]] = [on(y, from), on(y, to)]
    return sv('line', { x1, y1, x2, y2, ...more })
  }
  return sv('svg', { viewBox: '0 0 104 104', width: 104, height: 104, 'aria-hidden': 'true' },
    ...Array.from({ length: 41 }, (_, at) => line(at * 2, 46, at % 5 ? 42 : 37, { stroke: 'var(--lead)', 'stroke-width': at === 15 ? 3 : 1 })),
    wait >= 0 && line(wait, 0, 35, { stroke: 'var(--ink)', 'stroke-width': 2.5 }),
    sv('circle', { cx: 52, cy: 52, r: 4, fill: 'var(--ink)' }),
    sv('text', { x: 52, y: 92, 'font-size': 20, 'font-weight': 600, 'text-anchor': 'middle', text: wait >= 0 ? wait : '–' }))
}

const pairsIn = (title: string) => {
  const text = title.replace(/[\s　（）()／・、第巻0-9０-９]/g, '')
  return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, at) => text.slice(at, at + 2)))
}
const seriesOf = (title: string) => title.replace(/第?[0-9０-９]+(巻|回)?|（[0-9０-９]+）/g, '').trim()
type Near = { i: number; score: number; countries: number; themes: number; alike: number }

function related(i: number): Near[] {
  const countries = new Set(rowC(i))
  const near: Near[] = []
  for (let j = 0; j < N; j++) {
    const gap = Math.abs(EY[j] - EY[i])
    if (j === i || !EY[j] || gap > 3) continue
    let shared = 0
    for (let k = CO[j]; k < CO[j + 1]; k++) if (countries.has(CF[k])) shared++
    const both = TH[j] & TH[i]
    if (!shared && !both) continue
    let themes = 0
    for (let rest = both; rest; rest &= rest - 1) themes++
    near.push({ i: j, countries: shared, themes, alike: 0, score: shared * 2 + themes * 1.4 - gap * 0.5 + (FL[j] & SCANNED ? 1.2 : 0) + (FL[j] & 1 ? 0.4 : 0) })
  }
  const mine = pairsIn(TITLE[i])
  const best = near.sort((a, b) => b.score - a.score).slice(0, 1500).map((one) => {
    const theirs = pairsIn(TITLE[one.i])
    const alike = [...mine].filter((pair) => theirs.has(pair)).length / Math.max(6, Math.min(mine.size, theirs.size))
    return { ...one, alike, score: one.score + 5 * alike }
  }).sort((a, b) => b.score - a.score)
  const seen = new Map<string, number>()
  return best.filter(({ i: j }) => {
    const series = seriesOf(TITLE[j])
    seen.set(series, (seen.get(series) ?? 0) + 1)
    return seen.get(series)! <= 2
  }).slice(0, 7)
}

let before: Element | null = null
const onPage = (run: () => void) => (isPhone() ? closeCard(run) : run())
export function cover() {
  const isOver = !box().hidden && isPhone()
  box().ariaModal = String(isOver)
  document.documentElement.toggleAttribute('data-card', isOver)
  for (const part of ['top', 'page']) $(part).inert = isOver
}
const box = () => $('card')
const section = (title: string, ...children: (Node | false)[]) => el('div', { class: 'c-sec' }, el('h4', { text: title }), ...children)
const outside = (text: string, href: string, isMain = false) => el('a', { class: isMain ? 'main' : null, href, target: '_blank', rel: 'noopener', text })
const listed = () => (code() === 'ja' || code() === 'zh' ? '、' : ', ')

function scanPart(i: number) {
  const { card, read } = X
  const scan = SCAN.get(i)
  if (!scan) return false
  if (!about.scans) return el('div', { class: 'c-sec' }, el('p', { class: 'wk', text: L(read.elsewhere) }))
  return el('div', { class: 'c-sec' },
    el('div', { class: 'peek' }, ...Array.from({ length: Math.min(SAMPLES, scan.f[0][0]) }, (_, at) => el('button', { type: 'button', 'aria-label': `${L(read.open)} ${at + 1}`, onclick: () => openReader(1, at + 1) },
      el('img', { src: `${base}/files/${idOf(i)}/1/${at + 1}/200`, alt: '', loading: 'lazy', decoding: 'async' })))),
    el('div', { class: 'links' },
      el('button', { class: 'main', type: 'button', id: 'readScan', text: `${L(read.open)} (${number(pagesOf(i))} ${L(card.pages)})`, onclick: () => openReader(1, 1) }),
      ...scan.f.map(([pages, size], at) => outside(`${L(card.readPdf)}${scan.f.length > 1 ? ` ${at + 1}` : ''} (${number(pages)} ${L(card.pages)}, ${Math.round(size / 1e6)} MB)`, `${base}/files/${idOf(i)}/${at + 1}.pdf`))))
}

function label(i: number) {
  const { card } = X
  const [hue, title, day] = [hueOf(i), translated(i), A.releases[REL[i]]]
  const facts: [string, Node | string][] = [
    [L(card.released), el('button', { class: 'tag', type: 'button', text: day, onclick: () => onPage(() => set({ day: REL[i] }, 'db')) })],
    [L(card.period), `${month(START[i])} – ${month(END[i])}`], [L(card.office), A.offices[OFF[i]] || '–'], [L(card.ref), BUN[i] || '–'],
  ]
  const tag = (text: string, run: () => void, more = {}) => el('button', { class: 'tag', type: 'button', text, onclick: run, ...more })
  return el('div', { class: 'label', style: hue ? `--hue:${HUE[hue]};--on:${hue === 'cn' ? '#fff' : '#000'}` : null },
    el('div', { class: 'l-top' },
      el('div', { class: 'id' }, el('span', { text: idOf(i) }), el('span', { text: accessOf(i) })),
      el('h3', { id: 'cardTitle', text: title || TITLE[i], lang: title ? null : 'ja' }), title && el('p', { lang: 'ja', text: TITLE[i] })),
    el('div', { class: 'l-grid' },
      el('div', { title: L(card.wait) }, dial(WAIT[i]), el('div', { class: 'l-wait', text: L(card.wait) })),
      el('div', {}, ruler(i, 250), el('dl', { class: 'kv' }, ...facts.flatMap(([name, value]) => [el('dt', { text: name }), el('dd', {}, value)])))),
    el('div', { class: 'l-row' }, el('div', { class: 'tags' },
      ...rowC(i).map((at) => tag(nameC(at), () => onPage(() => { set({ c: at }, 'net'); spin(C[at].lon, C[at].lat * 0.7) }), { style: HUE[C[at].g] ? `--h:${HUE[C[at].g]}` : null })),
      ...rowT(i).map((at) => tag(nameT(at), () => onPage(() => set({ t: at }, 'net')))),
      tag(A.classes[CLS[i]].split('/').slice(1).join(' / '), () => onPage(() => set({ cls: A.classes[CLS[i]] }, 'db')), { lang: 'ja' }))),
    el('div', { class: 'l-row' }, barcode(idOf(i))))
}

function wordsOn(i: number): (Node | false)[] {
  const { card } = X
  const scan = SCAN.get(i)
  const summary = (S.lang && scan?.s?.[S.lang - 1]) || ''
  const note = late.notes?.[i] ?? ''
  const contents = (late.contents?.[i] ?? '').split('｜').map((line) => line.trim()).filter(Boolean)
  const [countries, themes] = [rowC(i).map((at) => C[at].k), rowT(i).map((at) => T[at].k)]
  const american = X.frus.filter(({ y, c, t }) => EY[i] >= y[0] && EY[i] <= y[1] && (countries.some((one) => c.includes(one)) || themes.some((one) => t.includes(one))))
  return [
    note || summary
      ? section(L(card.summary), !!summary && el('p', { text: summary }), !!summary && el('p', { class: 'wk', text: L(card.working) }), !!note && el('p', { class: 'source', lang: 'ja', text: note }))
      : !!late.notes && el('div', { class: 'c-sec' }, el('p', { class: 'wk', text: L(card.noSummary) })),
    section(L(card.related), ...related(i).map((one) => {
      const [title, otherDay] = [translated(one.i), REL[one.i] !== REL[i]]
      const why = [A.releases[REL[one.i]], one.alike > 0.5 && L(card.why.n), one.countries > 0 && L(card.why.c), one.themes > 0 && L(card.why.t), otherDay && L(card.why.d)]
      return el('button', { class: 'rel', type: 'button', onclick: () => openCard(one.i) }, el('span', { lang: title ? null : 'ja', text: title || TITLE[one.i] }), el('small', { text: why.filter(Boolean).join(listed()) }))
    })),
    american.length > 0 && section(L(card.frus), el('div', { class: 'links' }, ...american.map(({ n, v }) => outside(n, `${X.sites.frus}${v}`)))),
    contents.length > 0 && section(L(card.contents), el('ul', { class: 'toc', lang: 'ja' }, ...contents.slice(0, 200).map((text) => el('li', { text })))),
  ]
}

export function openCard(i: number | undefined, isSame = false) {
  if (i === undefined || i < 0) return
  const { card, ui } = X
  const wasClosed = box().hidden
  if (wasClosed) before = document.activeElement
  if (S.cur !== i) S.page = 0
  S.cur = i
  const place = found.list.indexOf(i)
  const step = (by: number, text: string) => {
    const next = place < 0 ? undefined : found.list[place + by]
    return el('button', { class: 'btn', type: 'button', text, disabled: next === undefined, onclick: () => openCard(next) })
  }
  const cite = `${L(card.archive)}, 「${TITLE[i]}」, ${BUN[i]}, ${idOf(i)}, ${A.releases[REL[i]]}`
  box().replaceChildren(...[
    el('div', { class: 'c-bar' }, step(-1, L(ui.prev)), step(1, L(ui.next)), el('span', { class: 'sp' }), el('button', { class: 'btn', type: 'button', text: L(ui.close), onclick: () => closeCard() })),
    label(i), scanPart(i),
    el('div', { class: 'c-sec' }, el('div', { class: 'links' },
      A.jref[i] && outside(`${L(card.jacar)} ${A.jref[i]}`, `${X.sites.jacar}${A.jref[i]}`, !SCAN.has(i)),
      outside(L(card.official), X.sites.official),
      el('button', { type: 'button', id: 'cite', text: L(card.cite), onclick: () => copy(cite, L(ui.copied)) }))),
    ...wordsOn(i),
  ].filter((part): part is HTMLDivElement => !!part))
  box().hidden = false
  cover()
  if (!isSame) {
    box().scrollTop = 0
    if (wasClosed) box().querySelector<HTMLElement>('.c-bar button:last-child')!.focus({ preventScroll: true })
  }
  clearRows()
  drawShelf()
  save(wasClosed && !isSame)
}

export function shutCard() {
  box().hidden = true
  cover()
  S.cur = -1
  S.page = 0
  clearRows()
  drawShelf()
  if (before instanceof HTMLElement || before instanceof SVGElement) if (before.isConnected) before.focus({ preventScroll: true })
}

export function closeCard(after?: () => void) {
  shutCard()
  back(after)
}
