import { X, about, ask, base, idOf, type Shapes } from './data.ts'
import { $, calm, copy, el, toast } from './dom.ts'
import { S, save } from './state.ts'
import { L, fill, number, titleOf } from './words.ts'

const WIDTHS = [900, 1600, 2400]
const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3]
const SHEET = 940
const NEAR = '120% 0px'
type Sheet = { box: HTMLElement; image: HTMLImageElement | null; shape: number }
type Open = { i: number; parts: Shapes; sheets: Sheet[]; thumbs: HTMLElement[]; pages: HTMLElement; list: HTMLElement; field: HTMLInputElement; zoom: number; watch: IntersectionObserver[] }

const box = () => $('read')
let open: Open | null = null
let before: Element | null = null
let asked = 0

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
    save()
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

function zoomTo(zoom: number) {
  if (!open) return
  const { pages, sheets } = open
  const sheet = sheets[pageHere(open) - 1].box
  const [down, across] = [(pages.scrollTop + pages.clientHeight / 2 - sheet.offsetTop) / sheet.offsetHeight, (pages.scrollLeft + pages.clientWidth / 2) / pages.scrollWidth]
  open.zoom = zoom
  pages.style.setProperty('--zoom', String(zoom))
  pages.scrollTo({ top: sheet.offsetTop + down * sheet.offsetHeight - pages.clientHeight / 2, left: across * pages.scrollWidth - pages.clientWidth / 2, behavior: 'instant' })
  box().querySelector('.r-zoom')!.textContent = `${Math.round(zoom * 100)}%`
  const here = pageHere(open)
  for (const at of [here - 2, here - 1, here]) if (sheets[at]) fillSheet(open, at)
}
const zoomBy = (step: number) => open && zoomTo(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(open.zoom) + step))])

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

function build(i: number, parts: Shapes): Open {
  const { read, ui } = X
  const { shapes, bytes } = parts[S.part - 1]
  const button = (text: string, run: () => void, more = {}) => el('button', { class: 'btn', type: 'button', text, onclick: run, ...more })
  const field = el('input', { type: 'text', inputmode: 'numeric', 'aria-label': L(read.go), value: S.page })
  field.addEventListener('change', () => turnTo(Number(field.value)))
  const sheets = shapes.map((shape, at): Sheet => ({ shape, image: null, box: el('div', { class: 'sheet', 'data-at': at, style: `aspect-ratio:${shape}/1000;--wide:${Math.round(Math.min(SHEET, SHEET * Math.max(0.8, shape / 707)))}px` }) }))
  const thumbs = shapes.map((shape, at) => el('button', { class: 'thumb', type: 'button', 'data-at': at, 'aria-label': fill(L(read.page), { a: number(at + 1), b: number(shapes.length) }), onclick: () => turnTo(at + 1) },
    el('span', { class: 'thumb__page', style: `aspect-ratio:${shape}/1000` }), el('span', { text: number(at + 1) })))
  const pages = el('div', { class: 'r-pages', tabindex: 0, role: 'group', 'aria-label': titleOf(i) }, ...sheets.map((sheet) => sheet.box))
  const list = el('nav', { class: 'r-list', 'aria-label': L(read.pages) }, ...thumbs)
  box().replaceChildren(
    el('div', { class: 'r-bar' },
      button('☰', () => box().toggleAttribute('data-list'), { class: 'btn r-toggle', 'aria-label': L(read.pages), title: L(read.pages) }),
      el('h2', { id: 'readTitle', text: titleOf(i), title: titleOf(i) }),
      parts.length > 1 && el('div', { class: 'seg r-parts', role: 'group' }, ...parts.map((_, at) => button(fill(L(read.part), { a: at + 1 }), () => openReader(at + 1, 1), { class: null, 'aria-pressed': String(S.part === at + 1) }))),
      el('div', { class: 'r-turn' }, button('‹', () => turnTo(S.page - 1), { 'aria-label': L(read.prev) }), field, el('span', { text: `/ ${number(shapes.length)}` }), button('›', () => turnTo(S.page + 1), { 'aria-label': L(read.next) })),
      el('div', { class: 'r-turn r-zooms' }, button('−', () => zoomBy(-1), { 'aria-label': L(read.further) }), button('100%', () => zoomTo(1), { class: 'btn r-zoom', title: L(read.fit) }), button('+', () => zoomBy(1), { 'aria-label': L(read.nearer) })),
      button(L(read.link), () => copy(location.href, L(ui.copied)), { class: 'btn r-link' }),
      el('a', { class: 'btn r-pdf', href: `${base}/files/${idOf(i)}/${S.part}.pdf#page=${S.page}`, target: '_blank', rel: 'noopener', text: `PDF ${Math.round(bytes / 1e6)} MB` }),
      button(L(ui.close), () => closeReader(), { class: 'btn r-close' })),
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
  box().toggleAttribute('data-list', innerWidth > 900)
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
  if (!isQuiet) save()
  const back = before?.isConnected ? before : $('readScan')
  if (back instanceof HTMLElement) back.focus({ preventScroll: true })
}
export const isReading = () => !!open

export function listenReader() {
  box().addEventListener('keydown', (event) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.stopPropagation()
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
  addEventListener('resize', () => { if (open) turnTo(S.page) })
}
