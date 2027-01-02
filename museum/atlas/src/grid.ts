import { A, BUN, CLS, END, FL, REL, SCANNED, START, TITLE, WAIT, X, idOf, pagesOf, ST, rowC, rowT, late } from './data.ts'
import { $, HUE, el, glyph, isPhone, sv, toast } from './dom.ts'
import { openCard } from './card.ts'
import { S, found, order, set, type Sort } from './state.ts'
import { L, accessOf, code, fill, hueOf, isEnglish, month, nameC, nameT, number, translated } from './words.ts'

const ROW = 56
const PAGE = 20
let page = 0
let listed = ''
const rows = new Map<number, HTMLElement>()
const body = () => $('gBody')

export function clearRows() {
  rows.forEach((row) => row.remove())
  rows.clear()
  drawRows()
}

export function drawGrid() {
  const { cols, only } = X.db
  const heads: [Sort, string][] = [['st', L(cols.st)], ['title', L(cols.title)], ['e', L(cols.e)], ['rel', L(cols.rel)], ['w', L(cols.w)], ['id', L(cols.id)], ['scan', L(only.scan)]]
  $('gHead').replaceChildren(...heads.map(([key, text]) => el('button', {
    type: 'button', role: 'columnheader', 'aria-sort': S.sort === key ? (S.dir > 0 ? 'ascending' : 'descending') : 'none', text,
    onclick: () => {
      S.dir = S.sort === key ? -S.dir : key === 'title' || key === 'st' ? 1 : -1
      S.sort = key
      order()
      drawGrid()
    },
  })))
  const flags = [['scan', SCANNED], ['jacar', 2], ['note', 1]] as const
  $('dbBar').replaceChildren(
    ...flags.map(([key, flag]) => el('button', { class: 'btn', type: 'button', 'aria-pressed': String(!!(S.fl & flag)), text: L(only[key]), onclick: () => set({ fl: S.fl ^ flag }) })),
    el('button', { class: 'btn', type: 'button', text: L(X.ui.exportCsv), onclick: exportCsv }))
  $('gPad').style.height = `${found.list.length * ROW}px`
  $('gPad').replaceChildren(...(found.list.length ? [] : [el('p', { class: 'empty', text: L(X.ui.none) })]))
  const next = [S.sort, S.dir, found.list.length, found.list[0], found.list.at(-1)].join()
  if (next !== listed) {
    body().scrollTop = 0
    page = 0
  }
  listed = next
  clearRows()
}

function turn(to: number) {
  page = to
  clearRows()
  $('grid').scrollIntoView({ block: 'start', behavior: 'instant' })
}

function drawPager(from: number, to: number) {
  const last = found.list.length
  const arrow = (text: string, name: string, by: number, isOff: boolean) => el('button', { class: 'btn', type: 'button', text, 'aria-label': name, disabled: isOff, onclick: () => turn(page + by) })
  $('gPager').hidden = !isPhone() || last <= PAGE
  $('gPager').replaceChildren(arrow('‹', L(X.read.prev), -1, !from), el('span', { text: `${number(from + 1)}–${number(to)} / ${number(last)}` }), arrow('›', L(X.read.next), 1, to >= last))
}

const FIRST_MONTH = (1945 - 1900) * 12 + 1
const MONTHS = 600
export function ruler(i: number, wide = 168) {
  const x = (m: number) => 2 + ((Math.max(FIRST_MONTH, Math.min(FIRST_MONTH + MONTHS - 1, m)) - FIRST_MONTH) / MONTHS) * (wide - 4)
  const thin = { stroke: 'currentColor', 'stroke-opacity': 0.5, 'stroke-width': 0.8 }
  const from = START[i] ? x(START[i]) : x(END[i])
  return sv('svg', { viewBox: `0 0 ${wide} 34`, width: wide, height: 34, 'aria-hidden': 'true' },
    ...Array.from({ length: 11 }, (_, n) => sv('line', { x1: x(FIRST_MONTH + n * 60), x2: x(FIRST_MONTH + n * 60), y1: n % 2 ? 9 : 12, y2: 15, ...thin })),
    sv('line', { x1: 2, x2: wide - 2, y1: 15, y2: 15, ...thin }),
    END[i] > 0 && sv('rect', { x: from, y: 3, width: Math.max(2.5, x(END[i]) - from), height: 9, fill: 'currentColor' }),
    sv('text', { x: 2, y: 30, 'font-size': 11.5, style: 'font-family:var(--mono);fill:currentColor', text: START[i] || END[i] ? `${month(START[i])} – ${month(END[i])}` : '' }))
}

function rowOf(i: number, at: number) {
  const title = translated(i)
  const tags = [...rowC(i).map(nameC), ...rowT(i).map(nameT)].join(isEnglish() || code() === 'ko' ? ', ' : '、')
  const isOn = S.cur === i
  const cell = (more: object, ...children: (Node | false)[]) => el('div', { role: 'gridcell', ...more }, ...children)
  return el('div', { class: `row${isOn ? ' cur' : ''}`, role: 'row', style: `top:${at * ROW}px`, onclick: () => openCard(i) },
    cell({ class: 'st' }, glyph(ST[i], isOn ? '#000' : HUE[hueOf(i)] ?? 'var(--lead)'), el('em', { text: accessOf(i) })),
    cell({ class: 'ti' }, el('span', { text: title || TITLE[i], lang: title ? null : 'ja', title: TITLE[i] }), el('span', { class: 'gl', lang: title ? 'ja' : null, text: title ? TITLE[i] : tags })),
    cell({}, ruler(i)), cell({ class: 'num', text: A.releases[REL[i]] }), cell({ class: 'num', text: WAIT[i] >= 0 ? WAIT[i] : '' }), cell({ class: 'num', text: idOf(i) }),
    cell({}, !!(FL[i] & SCANNED) && el('span', { class: 'scan', text: `${number(pagesOf(i))} ${L(X.card.pages)}` })))
}

export function drawRows() {
  const isPaged = isPhone()
  const { scrollTop, clientHeight } = body()
  const from = isPaged ? page * PAGE : Math.max(0, Math.floor(scrollTop / ROW) - 4)
  const to = Math.min(found.list.length, isPaged ? from + PAGE : Math.ceil((scrollTop + clientHeight) / ROW) + 4)
  drawPager(from, to)
  for (const [at, row] of rows) {
    if (at >= from && at < to) continue
    row.remove()
    rows.delete(at)
  }
  for (let at = from; at < to; at++) {
    if (rows.has(at)) continue
    const row = rowOf(found.list[at], at)
    rows.set(at, row)
    $('gPad').append(row)
  }
  const first = isPaged ? from : Math.floor(scrollTop / ROW)
  const shown = found.list.length ? fill(L(X.db.page), { a: number(first + 1), b: number(isPaged ? to : Math.min(found.list.length, first + Math.ceil(clientHeight / ROW))) }) + (code() === 'ja' || code() === 'zh' ? '。' : '. ') : ''
  $('dbNote').textContent = shown + L(late.notes && late.contents ? X.ui.loaded : X.ui.loading)
}

function exportCsv() {
  const quoted = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
  const lines = [['id', 'class_no', 'title_ja', `title_${code()}`, 'access', 'start', 'end', 'released', 'wait_years', 'countries', 'themes', 'class', 'jacar_ref'].join(',')]
  for (const i of found.list) {
    lines.push([
      idOf(i), BUN[i], TITLE[i], translated(i), accessOf(i), month(START[i]), month(END[i]), A.releases[REL[i]], WAIT[i] >= 0 ? WAIT[i] : '',
      rowC(i).map(nameC).join('; '), rowT(i).map(nameT).join('; '), A.classes[CLS[i]], A.jref[i],
    ].map(quoted).join(','))
  }
  const href = URL.createObjectURL(new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv' }))
  const save = el('a', { href, download: `atlas-${found.list.length}.csv` })
  document.body.append(save)
  save.click()
  save.remove()
  setTimeout(() => URL.revokeObjectURL(href), 4000)
  toast(fill(L(X.ui.saved), { n: number(found.list.length) }))
}

export function listenGrid() {
  body().addEventListener('scroll', () => requestAnimationFrame(drawRows))
  $('grid').addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step || event.target !== $('grid') || !found.list.length) return
    event.preventDefault()
    const at = Math.max(0, Math.min(found.list.length - 1, found.list.indexOf(S.cur) + step))
    page = Math.floor(at / PAGE)
    body().scrollTop = Math.max(0, at * ROW - 200)
    openCard(found.list[at])
    $('grid').focus()
  })
}
