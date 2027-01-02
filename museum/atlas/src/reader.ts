import { X, about, ask, base, idOf, type Shapes } from './data.ts'
import { pinch, zoomAround, type Point } from '../../frontend/src/ui/pinch.ts'
import { $, calm, copy, el, isPhone, sv, toast } from './dom.ts'
import { S, back, save } from './state.ts'
import { L, fill, number, titleOf } from './words.ts'

const WIDTHS = [900, 1600, 2400]
const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3]
const CLOSE = 2.5
const SETTLED = 200
const SHEET = 940
const NEAR = '120% 0px'
type Sheet = { box: HTMLElement; image: HTMLImageElement | null; shape: number }
type Open = { i: number; parts: Shapes; sheets: Sheet[]; thumbs: HTMLElement[]; pages: HTMLElement; list: HTMLElement; field: HTMLInputElement; zoom: number; watch: IntersectionObserver[] }

const box = () => $('read')
let open: Open | null = null
let before: Element | null = null
let asked = 0
let [saving, filling] = [0, 0]

const address = (one: Open, page: number, width: number) => `${base}/files/${idOf(one.i)}/${S.part}/${page}/${width}`
const widthFor = (box: HTMLElement) => WIDTHS.find((width) => width >= box.clientWidth * Math.min(2, devicePixelRatio)) ?? WIDTHS.at(-1)!

function fillSheet(one: Open, at: number) {
  const sheet = one.sheets[at]
  const width = widthFor(sheet.box)
  if (sheet.image && Number(sheet.image.dataset.width) >= width) return
  const image = el('img', { alt: fill(L(X.read.page), { a: number(at + 1), b: number(one.sheets.length) }), decoding: 'async', draggable: 'false', 'data-width': width })
  const show = () => {
    sheet.box.replaceChildren(image)
    sheet.image = image
  }
  image.addEventListener('load', show)
  image.addEventListener('error', () => {
    if (sheet.image) return
    sheet.box.replaceChildren(el('button', { class: 'btn', type: 'button', text: L(X.read.failed), onclick: () => { sheet.box.replaceChildren(); fillSheet(one, at) } }))
  })
  image.src = address(one, at + 1, width)
}

function mark(one: Open, page: number) {
  if (page !== S.page) {
    S.page = page
    clearTimeout(saving)
    saving = window.setTimeout(save, SETTLED)
  }
  if (document.activeElement !== one.field) one.field.value = String(page)
  one.thumbs.forEach((thumb, at) => thumb.toggleAttribute('aria-current', at + 1 === page))
  const thumb = one.thumbs[page - 1]
  const { scrollTop, clientHeight } = one.list
  if (thumb.offsetTop < scrollTop || thumb.offsetTop + thumb.offsetHeight > scrollTop + clientHeight) one.list.scrollTop = thumb.offsetTop - clientHeight / 3
}

function pageHere({ pages, sheets }: Open): number {
  const line = pages.scrollTop + pages.clientHeight * 0.4
  let [low, high] = [0, sheets.length - 1]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (sheets[middle].box.offsetTop <= line) low = middle
    else high = middle - 1
  }
  return low + 1
}

function turnTo(page: number, isSmooth = false) {
  if (!open) return
  const to = Math.max(1, Math.min(open.sheets.length, Math.round(page) || 1))
  open.pages.scrollTo({ top: open.sheets[to - 1].box.offsetTop - 12, behavior: isSmooth && !calm ? 'smooth' : 'instant' })
  if (!isSmooth) mark(open, to)
}

function zoomTo(zoom: number, point?: Point) {
  if (!open) return
  const { pages, sheets } = open
  const { left, top } = pages.getBoundingClientRect()
  const at = point ?? { x: left + pages.clientWidth / 2, y: top + pages.clientHeight / 2 }
  const under = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('.sheet') ?? sheets[pageHere(open) - 1].box
  open.zoom = zoom
  zoomAround(pages, under, at, () => pages.style.setProperty('--zoom', String(zoom)))
  box().querySelector('.r-zoom')!.textContent = `${Math.round(zoom * 100)}%`
  clearTimeout(filling)
  filling = window.setTimeout(() => {
    if (!open) return
    const here = pageHere(open)
    for (const at of [here - 2, here - 1, here]) if (sheets[at]) fillSheet(open, at)
  }, SETTLED)
}
const zoomBy = (step: number) => open && zoomTo((step > 0 ? ZOOMS.find((zoom) => zoom > open!.zoom + 0.01) : ZOOMS.findLast((zoom) => zoom < open!.zoom - 0.01)) ?? open.zoom)

function grab(pages: HTMLElement) {
  let from: { x: number; y: number; left: number; top: number } | null = null
  pages.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button || event.offsetX > pages.clientWidth) return
    from = { x: event.clientX, y: event.clientY, left: pages.scrollLeft, top: pages.scrollTop }
  })
  addEventListener('pointermove', (event) => {
    if (from && pages.isConnected) pages.scrollTo({ left: from.left - event.clientX + from.x, top: from.top - event.clientY + from.y, behavior: 'instant' })
  })
  addEventListener('pointerup', () => { from = null })
}

function showList(isShown: boolean) {
  box().toggleAttribute('data-list', isShown)
  if (open && isShown) open.list.scrollTop = open.thumbs[S.page - 1].offsetTop - open.list.clientHeight / 3
}

function share() {
  save()
  const url = location.href
  if (!isPhone() || !navigator.share) return copy(url, L(X.ui.copied))
  navigator.share({ title: titleOf(S.cur), url }).catch((error: Error) => { if (error.name !== 'AbortError') copy(url, L(X.ui.copied)) })
}

function build(i: number, parts: Shapes): Open {
  const { read, ui } = X
  const { shapes, bytes } = parts[S.part - 1]
  const button = (text: string, run: () => void, more = {}) => el('button', { class: 'btn', type: 'button', text, onclick: run, ...more })
  const field = el('input', { type: 'text', inputmode: 'numeric', 'aria-label': L(read.go), value: S.page })
  field.addEventListener('change', () => turnTo(Number(field.value)))
  const sheets = shapes.map((shape, at): Sheet => ({ shape, image: null, box: el('div', { class: 'sheet', 'data-at': at, style: `aspect-ratio:${shape}/1000;--wide:${Math.round(Math.min(SHEET, SHEET * Math.max(0.8, shape / 707)))}px` }) }))
  const thumbs = shapes.map((shape, at) => el('button', { class: 'thumb', type: 'button', 'data-at': at, 'aria-label': fill(L(read.page), { a: number(at + 1), b: number(shapes.length) }), onclick: () => { turnTo(at + 1); if (isPhone()) showList(false) } },
    el('span', { class: 'thumb__page', style: `aspect-ratio:${shape}/1000` }), el('span', { text: number(at + 1) })))
  const pages = el('div', { class: 'r-pages', tabindex: 0, role: 'group', 'aria-label': titleOf(i) }, ...sheets.map((sheet) => sheet.box))
  const list = el('nav', { class: 'r-list', 'aria-label': L(read.pages) }, ...thumbs)
  const sign = (d: string) => sv('svg', { class: 'sign', viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' }, sv('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }))
  const both = (text: string, d: string) => [sign(d), el('span', { class: 'said', text })]
  box().replaceChildren(
    el('div', { class: 'r-bar' },
      el('h2', { id: 'readTitle', text: titleOf(i), title: titleOf(i) }),
      parts.length > 1 && el('div', { class: 'seg r-parts', role: 'group' }, ...parts.map((_, at) => button(fill(L(read.part), { a: at + 1 }), () => openReader(at + 1, 1), { class: null, 'aria-pressed': String(S.part === at + 1) }))),
      el('div', { class: 'r-tools' },
        button('☰', () => showList(!box().hasAttribute('data-list')), { class: 'btn r-toggle', 'aria-label': L(read.pages), title: L(read.pages) }),
        el('div', { class: 'r-turn' }, button('‹', () => turnTo(S.page - 1), { 'aria-label': L(read.prev) }), field, el('span', { text: `/ ${number(shapes.length)}` }), button('›', () => turnTo(S.page + 1), { 'aria-label': L(read.next) })),
        el('div', { class: 'r-turn r-zooms' }, button('−', () => zoomBy(-1), { 'aria-label': L(read.further) }), button('100%', () => zoomTo(1), { class: 'btn r-zoom', title: L(read.fit) }), button('+', () => zoomBy(1), { 'aria-label': L(read.nearer) }))),
      el('button', { class: 'btn r-link', type: 'button', 'aria-label': L(read.link), onclick: share }, ...both(L(read.link), 'M10 12.5v-10M6.5 5.5 10 2l3.5 3.5M6 9H4v8.5h12V9h-2')),
      el('a', { class: 'btn r-pdf', href: `${base}/files/${idOf(i)}/${S.part}.pdf#page=${S.page}`, target: '_blank', rel: 'noopener', 'aria-label': `PDF ${Math.round(bytes / 1e6)} MB` }, 'PDF', el('span', { class: 'said', text: ` ${Math.round(bytes / 1e6)} MB` })),
      el('button', { class: 'btn r-close', type: 'button', 'aria-label': L(ui.close), onclick: () => closeReader() }, ...both(L(ui.close), 'M4 4l12 12M16 4 4 16'))),
    el('div', { class: 'r-body' }, list, pages))
  return { i, parts, sheets, thumbs, pages, list, field, zoom: 1, watch: [] }
}

function listen(one: Open) {
  const near = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) fillSheet(one, Number((target as HTMLElement).dataset.at))
  }, { root: one.pages, rootMargin: NEAR })
  one.sheets.forEach((sheet) => near.observe(sheet.box))
  const small = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue
      small.unobserve(target)
      const at = Number((target as HTMLElement).dataset.at)
      target.firstElementChild!.append(el('img', { src: address(one, at + 1, 200), alt: '', decoding: 'async' }))
    }
  }, { root: one.list, rootMargin: NEAR })
  one.thumbs.forEach((thumb) => small.observe(thumb))
  one.watch = [near, small]
  let isWaiting = false
  one.pages.addEventListener('scroll', () => {
    if (isWaiting) return
    isWaiting = true
    requestAnimationFrame(() => {
      isWaiting = false
      if (open === one) mark(one, pageHere(one))
    })
  })
  grab(one.pages)
  pinch(one.pages, { least: 0.5, most: 5, close: CLOSE, now: () => one.zoom, set: zoomTo })
}

export async function openReader(part: number, page: number, isNew = true) {
  const i = S.cur
  const turn = ++asked
  if (!about.scans) {
    S.page = 0
    return save()
  }
  const isFirst = !open
  if (isFirst) before = document.activeElement
  let parts = open?.i === i ? open.parts : null
  try {
    parts ??= (await ask<{ parts: Shapes }>(`/files/${idOf(i)}`)).parts
  } catch {
    if (turn === asked) toast(L(X.read.shut))
  }
  if (turn !== asked) return
  if (!parts?.length) {
    S.page = 0
    return save()
  }
  open?.watch.forEach((watch) => watch.disconnect())
  S.part = Math.max(1, Math.min(parts.length, part))
  S.page = Math.max(1, Math.min(parts[S.part - 1].shapes.length, page))
  save(isNew && isFirst)
  box().hidden = false
  $('atlas').inert = true
  document.documentElement.toggleAttribute('data-reading', true)
  box().toggleAttribute('data-list', innerWidth > 900 && !isPhone())
  open = build(i, parts)
  turnTo(S.page)
  listen(open)
  open.pages.focus({ preventScroll: true })
}

export function closeReader(isQuiet = false) {
  asked++
  if (!open) return
  open.watch.forEach((watch) => watch.disconnect())
  open = null
  box().hidden = true
  box().replaceChildren()
  $('atlas').inert = false
  document.documentElement.toggleAttribute('data-reading', false)
  S.page = 0
  clearTimeout(saving)
  if (!isQuiet) back()
  const from = before?.isConnected ? before : $('readScan')
  if (from instanceof HTMLElement) from.focus({ preventScroll: true })
}
export const isReading = () => !!open

export function listenReader() {
  box().addEventListener('keydown', (event) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (isPhone() && box().hasAttribute('data-list')) return showList(false)
      return closeReader()
    }
    if (event.key === 'Tab') {
      const stops = [...box().querySelectorAll<HTMLElement>('a[href],button,input,[tabindex="0"]')].filter((stop) => stop.offsetParent && !stop.classList.contains('thumb'))
      const edge = event.shiftKey ? stops[0] : stops.at(-1)
      if (document.activeElement !== edge) return
      event.preventDefault()
      return (event.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
    if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return
    const keys: Record<string, () => void> = {
      ArrowRight: () => turnTo(S.page + 1), ArrowLeft: () => turnTo(S.page - 1), PageDown: () => turnTo(S.page + 1), PageUp: () => turnTo(S.page - 1),
      Home: () => turnTo(1), End: () => turnTo(open!.sheets.length), '+': () => zoomBy(1), '=': () => zoomBy(1), '-': () => zoomBy(-1), 0: () => zoomTo(1),
    }
    if (!keys[event.key]) return
    event.preventDefault()
    keys[event.key]()
  })
  let wide = innerWidth
  addEventListener('resize', () => {
    if (open && innerWidth !== wide) turnTo(S.page)
    wide = innerWidth
  })
}
