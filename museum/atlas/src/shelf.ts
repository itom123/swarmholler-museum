import { A, END, FACTS, REL, START, ST, TITLE, X, pagesOf } from './data.ts'
import { $, HUE, hover, press, sv, wideEnough } from './dom.ts'
import { openCard } from './card.ts'
import { S, failed, set } from './state.ts'
import { L, accessOf, files, hueOf, number, titleOf } from './words.ts'

const [WIDE, GAP, FOOT, BETWEEN] = [1380, 14, 190, 1.5]
const days = [...new Set(A.scans.map(({ i }) => REL[i]))].map((day) => ({ day, list: A.scans.filter(({ i }) => REL[i] === day).map(({ i }) => i) }))
const UNIT = (WIDE - GAP * (days.length - 1) - A.scans.length * BETWEEN) / FACTS.pages
const [FINGER_UNIT, FINGER] = [0.05, 16]

export function drawShelf() {
  const svg = $<SVGSVGElement>('shelfS')
  const isNarrow = innerWidth < wideEnough
  const [unit, least] = isNarrow ? [FINGER_UNIT, FINGER] : [UNIT, 1.5]
  let x = 0
  svg.replaceChildren(...days.flatMap(({ day, list }) => {
    const from = x
    const spines = list.map((i) => {
      const pages = pagesOf(i)
      const [left, wide, tall] = [x, Math.max(least, pages * unit), 128 + Math.min(52, Math.max(0, END[i] - START[i]) * 1.1)]
      x += wide + BETWEEN
      return sv('g', { class: `spine${failed[i] ? ' off' : ''}`, tabindex: 0, role: 'button', 'aria-label': titleOf(i), ...press(() => openCard(i)), ...hover(() => titleOf(i), () => [S.lang ? TITLE[i] : '', `${number(pages)} ${L(X.card.pages)}`, accessOf(i)]) },
        sv('rect', { x: left, y: FOOT - tall, width: wide, height: tall, fill: HUE[hueOf(i)] ?? 'var(--lead)' }),
        sv('rect', { x: left, y: FOOT - 26, width: wide, height: ST[i] ? 5 : 14, fill: 'var(--paper)', 'pointer-events': 'none' }),
        S.cur === i && sv('rect', { x: left - 1, y: FOOT - tall - 9, width: wide + 2, height: 6, fill: 'var(--ink)' }))
    })
    const [text, isOn, to] = [A.releases[day], S.day === day, x]
    x += GAP
    return [...spines,
      sv('line', { x1: from, x2: to - BETWEEN, y1: FOOT + 5, y2: FOOT + 5, stroke: 'var(--lead)', 'stroke-width': 1.5 }),
      sv('g', { class: `hit${isOn ? ' sel' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${text} ${files(list.length)}`, ...press(() => set({ day: isOn ? -1 : day })) },
        sv('rect', { class: 'fr', x: from, y: FOOT + 9, width: Math.max(56, to - from - 2), height: 40, rx: 2 }),
        sv('text', { x: from + 3, y: FOOT + 25, 'font-size': 12.5, 'font-weight': 600, text: text.slice(0, 7) }),
        sv('text', { x: from + 3, y: FOOT + 42, 'font-size': 12.5, text: files(list.length) }))]
  }))
  const wide = isNarrow ? x : WIDE
  svg.setAttribute('viewBox', `0 0 ${wide} ${FOOT + 54}`)
  svg.style.width = isNarrow ? `${wide}px` : ''
}
