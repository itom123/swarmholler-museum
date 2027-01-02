import './atlas.css'
import { A, X, about, ask, base, idOf, late } from './data.ts'
import { $, goTo, listenTips, tip, wideEnough } from './dom.ts'
import { closeCard, cover, openCard, shutCard } from './card.ts'
import { drawFindings, forgetFindings } from './findings.ts'
import { drawGlobe, gatherNet, listenGlobe } from './globe.ts'
import { clearRows, drawGrid, drawRows, listenGrid } from './grid.ts'
import { drawLens, gatherLens, listenLens, stop } from './lens.ts'
import { drawNet, drawSide, drawTables, listenTables } from './net.ts'
import { closeReader, isReading, listenReader, openReader } from './reader.ts'
import { learn } from './search.ts'
import { drawShelf } from './shelf.ts'
import { S, compute, followDark, found, hasLeft, load, onChange, onFile, only, save, set } from './state.ts'
import { drawTop, onLanguage } from './top.ts'
import { drawTour, showStep, walk } from './tour.ts'

const FACES = [['Atlas JP', 'jp400', '400'], ['Atlas JP', 'jp600', '600'], ['Atlas SC', 'sc400', '400'], ['Atlas SC', 'sc600', '600'], ['Atlas KR', 'kr400', '400'], ['Atlas KR', 'kr600', '600'], ['Atlas Mono', 'mono400', '400']] as const
for (const [family, file, weight] of FACES) document.fonts.add(new FontFace(family, `url(${base}/fonts/${file}.woff) format("woff")`, { weight, display: 'swap' }))

function draw() {
  gatherLens()
  gatherNet()
  drawTop()
  drawSide()
  drawTables()
  drawLens()
  drawGlobe()
  drawNet()
  drawFindings()
  drawShelf()
  drawGrid()
  drawTour()
}

function show() {
  const { cur, part, page } = S
  compute()
  draw()
  if (cur < 0) {
    closeReader(true)
    if (!$('card').hidden) shutCard()
    return
  }
  openCard(cur, true)
  S.page = page
  if (page) void openReader(part, page, false)
  else closeReader(true)
}

async function learnLate(part: 'notes' | 'contents') {
  late[part] = await ask<Record<string, string>>(`/${part}.json`)
  learn(part)
  if (S.q) {
    compute()
    draw()
  } else drawRows()
  if (S.cur >= 0 && !isReading()) openCard(S.cur, true)
}

$('atlas').hidden = false
load()
onChange(draw)
onFile((i) => openCard(i))
onLanguage(draw)
listenLens()
listenGlobe()
listenTables()
listenGrid()
listenReader()
listenTips()
show()
showStep()

followDark(draw)
$('night').addEventListener('click', () => {
  S.night = !S.night
  S.chosen = true
  draw()
  save()
})
$('brand').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }))
$('walk').addEventListener('click', () => walk(1))
$('hits').addEventListener('click', () => goTo($('db')))
addEventListener('popstate', () => {
  if (hasLeft()) return
  stop()
  load()
  show()
})

const field = $<HTMLInputElement>('q')
let typing = 0
field.addEventListener('input', () => {
  clearTimeout(typing)
  typing = window.setTimeout(() => set({ q: field.value }), 160)
})
field.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return
  clearTimeout(typing)
  field.blur()
  set({ q: field.value }, 'db')
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    tip()
    if (!$('card').hidden) closeCard()
    else if (S.step) walk(0)
  } else if (event.key === '/' && !isReading() && !(document.activeElement instanceof HTMLInputElement)) {
    event.preventDefault()
    field.focus()
  }
})
let [sizing, wide] = [0, innerWidth]
addEventListener('resize', () => {
  clearTimeout(sizing)
  sizing = window.setTimeout(() => {
    cover()
    if (innerWidth === wide) return drawRows()
    wide = innerWidth
    drawLens()
    drawGlobe()
    drawNet()
    drawFindings()
    drawShelf()
    clearRows()
  }, 80)
})
document.fonts.addEventListener('loadingdone', () => {
  drawLens()
  drawGlobe()
  if (innerWidth > wideEnough) return
  forgetFindings()
  drawNet()
  drawFindings()
})
void Promise.allSettled([learnLate('notes'), learnLate('contents')])
Object.assign(window, { __atlas: { S, set, only, openCard, closeCard, walk, about, text: X, data: A, idOf, get ready() { return !!(late.notes && late.contents) }, get SEL() { return found.list } } })
