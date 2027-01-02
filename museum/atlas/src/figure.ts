import { X } from './data.ts'
import { press, sv } from './dom.ts'

export const LEAD = 'var(--lead)'
export const DENSE = [LEAD, 'url(#part)', 'url(#ask)']

export const patterns = () => sv('defs', {},
  sv('pattern', { id: 'part', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, sv('rect', { width: 2, height: 5, fill: LEAD })),
  sv('pattern', { id: 'ask', width: 5, height: 5, patternUnits: 'userSpaceOnUse' }, sv('circle', { cx: 2.5, cy: 2.5, r: 0.8, fill: LEAD })))

export const hit = (name: string, isOn: boolean, run: () => void, more = {}) => ({ class: `hit${isOn ? ' sel' : ''}`, tabindex: 0, role: 'button', 'aria-label': name, ...press(run), ...more })
export const item = (key: string) => X.find.items.find(({ k }) => k === key)!

export function halves(text: string): string[] {
  const words = text.split(' ')
  const cuts = words.slice(1).map((_, at) => [words.slice(0, at + 1).join(' '), words.slice(at + 1).join(' ')])
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length))
  return cuts.reduce((best, cut) => (longest(cut) < longest(best) ? cut : best), [text])
}

export function squeeze(svg: SVGSVGElement) {
  const wide = [...svg.querySelectorAll<SVGTextElement>('text[data-room]')].map((text) => ({ text, part: Number(text.dataset.room) / (text.getComputedTextLength() || 1) })).filter(({ part }) => part < 1)
  for (const { text, part } of wide) text.setAttribute('font-size', String(Math.floor(Number(text.getAttribute('font-size')) * part * 10) / 10))
}
