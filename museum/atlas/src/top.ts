import { A, N, X, about, countryAt } from './data.ts'
import { $, HUE, copy, el, goTo, hover } from './dom.ts'
import { openCard } from './card.ts'
import { isPlaying, start, stop } from './lens.ts'
import { S, found, go, isFiltered, only, save, set, toggleAccess } from './state.ts'
import { L, code, files, fill, isEnglish, nameC, nameH, nameT, number, range, say, share, years } from './words.ts'
import type { Four } from './data.ts'

let redraw = () => {}
export const onLanguage = (next: () => void) => { redraw = next }

function chips() {
  const { hero, card, db, find } = X
  const chip = (text: string, run: () => void) => el('button', { class: 'chip', type: 'button', title: L(X.ui.remove), onclick: run }, el('span', { text }), el('i', { text: '×', 'aria-hidden': 'true' }))
  const drop = (text: string, change: Parameters<typeof set>[0]) => chip(text, () => {
    set(change)
    $<HTMLInputElement>('q').value = S.q
  })
  const inside = find.items.find(({ k }) => k === 'hidden')!.down
  const wait = S.w && (S.w[1] > 98 ? `${S.w[0]}–` : S.w[0] === S.w[1] ? years(S.w[0]) : `${S.w[0]}–${years(S.w[1])}`)
  return [
    S.q && drop(`“${S.q}”`, { q: '' }), S.c >= 0 && drop(nameC(S.c), { c: -1 }), S.t >= 0 && drop(nameT(S.t), { t: -1 }),
    S.e && drop(`${L(hero.top)} ${range(S.e)}`, { e: null }), S.day >= 0 && drop(`${L(card.released)} ${A.releases[S.day]}`, { day: -1 }), S.r && drop(`${L(hero.bottom)} ${range(S.r)}`, { r: null }),
    wait && drop(`${L(card.wait)} ${wait}`, { w: null }), S.cls && drop(S.cls.split('/').at(-1)!, { cls: '' }), S.hid >= 0 && drop(`${nameH(S.hid)} (${L(inside)})`, { hid: -1 }),
    ...['note', 'jacar', 'scan'].map((key, at) => ((S.fl >> at) & 1) > 0 && drop(L(db.only[key]), { fl: S.fl & ~(1 << at) })),
  ]
}

function tape() {
  const { ui } = X
  const all = found.access.reduce((sum, n) => sum + n, 0) || 1
  $('hits').textContent = `${number(found.list.length)} ${L(ui.files)}`
  const [shown, ofAll] = [el('b', { text: number(found.list.length) }), fill(L(ui.ofAll), { n: number(N) })]
  $('tape').replaceChildren(
    el('div', { class: 'n', 'aria-live': 'polite' }, ...(isEnglish() ? [shown, ` ${ofAll}`] : [`${ofAll} `, shown, L(ui.files)])),
    el('div', { class: 'acc', role: 'group', 'aria-label': L(X.db.cols.st) }, ...found.access.map((n, at) => el('button', {
      type: 'button', class: `d${at}`, style: `flex:${Math.max(n / all, 0.02)}`, 'aria-pressed': String(!!((S.st >> at) & 1)), 'aria-label': `${L(X.status[at])} ${files(n)}`, onclick: () => toggleAccess(at),
      ...hover(() => files(n), () => [`${L(X.status[at])} ${share(n, all)}`, L(X.statusNote[at])]),
    }))),
    el('div', { class: 'chips' }, ...chips()),
    el('div', { class: 'acts' },
      isFiltered() && el('button', { class: 'btn', type: 'button', id: 'reset', text: L(ui.reset), onclick: () => only({}) }),
      el('button', { class: 'btn', type: 'button', id: 'copyLink', text: L(ui.copyLink), onclick: () => copy(location.href, L(ui.copied)) })))
}

function legend() {
  const paint = (key: string, hex: string, ink: string, run: () => void) => el('button', { class: 'sw', type: 'button', style: `background:${hex};color:${ink}`, onclick: run },
    el('span', { text: L(X.key.use[key]) }), el('span', {}, el('b', { lang: 'ja', text: X.paints[key] }), el('small', { text: hex })))
  $('swatches').replaceChildren(
    paint('ruri', '#0B346E', '#fff', () => only({})), paint('kame', '#A5DEE4', '#000', () => goTo($('db'))),
    ...(['cn', 'kr', 'us', 'ru'] as const).map((key) => paint(key, HUE[key], key === 'cn' ? '#fff' : '#000', () => set({ c: countryAt[key] }, 'net'))))
  $('density').replaceChildren(...found.access.map((n, at) => el('button', { type: 'button', 'aria-pressed': String(!!((S.st >> at) & 1)), onclick: () => toggleAccess(at) }, el('i', { class: `d${at}` }), el('span', { text: `${L(X.status[at])}　${files(n)}` }))))
  $('method').replaceChildren(...X.src.method.map((text) => el('li', { text: say(text) })))
  $('sources').replaceChildren(...X.sources.map(([text, href]) => el('li', {}, href ? el('a', { href, target: '_blank', rel: 'noopener', text }) : text)))
}

function presets() {
  const play = el('button', { class: 'btn play', type: 'button', id: 'play', 'aria-pressed': String(isPlaying()), text: L(isPlaying() ? X.hero.stop : X.hero.play) })
  play.addEventListener('click', () => {
    if (isPlaying()) stop()
    else start(presets)
    presets()
  })
  $('presets').replaceChildren(el('span', { text: L(X.ui.start) }), ...X.presets.map(({ n, f }) => el('button', { class: 'btn', type: 'button', text: L(n), onclick: () => { stop(); go(f, '') } })), play)
}

export function drawTop() {
  const root = document.documentElement
  root.lang = code()
  root.toggleAttribute('data-night', S.night)
  document.title = L(X.ui.title)
  for (const node of document.querySelectorAll<HTMLElement>('[data-text]')) {
    const four = node.dataset.text!.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], X)
    node.textContent = say(four as Four)
  }
  $<HTMLInputElement>('q').placeholder = L(X.ui.search)
  $<HTMLAnchorElement>('home').href = `/archive/${about.id}`
  $('home').ariaLabel = L(X.ui.museum)
  $('home').replaceChildren('←', el('span', { text: ` ${L(X.ui.museum)}` }))
  $('langs').replaceChildren(...X.langs.map(([lang, name], at) => el('button', {
    type: 'button', lang, 'aria-pressed': String(at === S.lang), text: name,
    onclick: () => {
      S.lang = at
      redraw()
      if (S.cur >= 0) openCard(S.cur, true)
      save()
    },
  })))
  $('night').textContent = L(S.night ? X.ui.light : X.ui.night)
  $('night').setAttribute('aria-pressed', String(S.night))
  tape()
  presets()
  legend()
}
