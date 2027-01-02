import { X } from './data.ts'
import { $, el, goTo, isPhone } from './dom.ts'
import { closeCard } from './card.ts'
import { S, go, only, save } from './state.ts'
import { L, say } from './words.ts'

const items = X.find.items
const figure = (step: number) => document.querySelector<HTMLElement>(`.find[data-k=${items[step - 1].k}]`)!

export function drawTour() {
  const { tour } = X
  $('walk').textContent = L(tour.start)
  document.documentElement.toggleAttribute('data-walk', S.step > 0)
  document.querySelectorAll('.find').forEach((one) => one.toggleAttribute('data-lit', S.step > 0 && one === figure(S.step)))
  const box = $('guide')
  box.hidden = !S.step
  if (!S.step) return box.replaceChildren()
  const one = items[S.step - 1]
  const button = (text: string, run: () => void, more = {}) => el('button', { class: 'btn', type: 'button', text, onclick: run, ...more })
  const active = box.contains(document.activeElement) ? [...box.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1
  box.setAttribute('aria-label', L(tour.name))
  box.replaceChildren(
    el('div', { class: 'g-dots', role: 'group', 'aria-label': L(tour.name) }, ...items.map((item, at) => button(String(at + 1), () => walk(at + 1), { class: null, 'aria-label': `${at + 1}. ${say(item.t)}`, 'aria-current': S.step === at + 1 ? 'step' : null }))),
    el('p', { class: 'vh', 'aria-live': 'polite', text: say(one.t) }),
    el('div', { class: 'g-acts' },
      button(L(tour.prev), () => walk(S.step - 1), { disabled: S.step === 1 }),
      button(L(tour.next), () => walk(S.step + 1), { class: 'btn main', disabled: S.step === items.length }),
      button(say(one.a), () => go(one.go)),
      button(L(tour.end), () => walk(0))))
  box.querySelectorAll('button')[active]?.focus({ preventScroll: true })
}

export function walk(step: number) {
  S.step = Math.max(0, Math.min(items.length, step))
  if (!S.step) {
    drawTour()
    save()
    return $('walk').focus({ preventScroll: true })
  }
  const show = () => {
    only({})
    goTo(figure(step), isPhone() ? 'start' : 'center')
  }
  if ($('card').hidden) show()
  else closeCard(show)
}
export const showStep = () => { if (S.step) goTo(figure(S.step), 'center') }
