import { $, goTo } from './dom.ts'
import { A, C, CF, CLS, CO, EY, FL, FACTS, H, HI, ID, END, N, REL, RY, SCANNED, ST, T, TH, TITLE, WAIT, X, byId, countryAt, hiddenAt, idOf, pagesOf, relYear, themeAt, type Spec } from './data.ts'
import { classesIn, hitsOf, norm } from './search.ts'

export type Span = [number, number]
type Filters = { q: string; st: number; c: number; t: number; e: Span | null; r: Span | null; day: number; cls: string; hid: number; fl: number; w: Span | null }
export type Sort = 'st' | 'title' | 'e' | 'rel' | 'w' | 'id' | 'scan'
type Place = { lang: number; night: boolean; chosen: boolean; sort: Sort; dir: number; cur: number; part: number; page: number; step: number; swap: Record<string, boolean> }

const BLANK: Filters = { q: '', st: 7, c: -1, t: -1, e: null, r: null, day: -1, cls: '', hid: -1, fl: 0, w: null }
export const B = { st: 1, c: 2, t: 4, e: 8, r: 16, cls: 32, hid: 64, fl: 128, q: 256, w: 512 }
const dark = matchMedia('(prefers-color-scheme: dark)')
export const S: Filters & Place = { ...BLANK, lang: 0, night: dark.matches, chosen: false, sort: 'rel', dir: -1, cur: -1, part: 1, page: 0, step: 0, swap: {} }

export const failed = new Uint16Array(N)
export const found: { list: number[]; access: number[] } = { list: [], access: [0, 0, 0] }

export function compute() {
  const words = norm(S.q.trim()).split(/\s+/).filter(Boolean).map(hitsOf)
  const inClass = classesIn(S.cls)
  found.list = []
  found.access = [0, 0, 0]
  for (let i = 0; i < N; i++) {
    let mask = 0
    if (!((S.st >> ST[i]) & 1)) mask |= B.st
    if (S.c >= 0) {
      let ok = false
      for (let j = CO[i]; j < CO[i + 1] && !ok; j++) ok = CF[j] === S.c
      if (!ok) mask |= B.c
    }
    if (S.t >= 0 && !((TH[i] >>> S.t) & 1)) mask |= B.t
    if (S.e && !(EY[i] >= S.e[0] && EY[i] <= S.e[1])) mask |= B.e
    if (S.day >= 0 ? REL[i] !== S.day : S.r && !(RY[i] >= S.r[0] && RY[i] <= S.r[1])) mask |= B.r
    if (!inClass[CLS[i]]) mask |= B.cls
    if (S.hid >= 0 && !((HI[i] >> S.hid) & 1)) mask |= B.hid
    if (S.fl && (FL[i] & S.fl) !== S.fl) mask |= B.fl
    if (S.w && !(WAIT[i] >= S.w[0] && WAIT[i] <= S.w[1])) mask |= B.w
    if (words.some((hits) => !hits[i])) mask |= B.q
    failed[i] = mask
    if (!mask) found.list.push(i)
    if (!(mask & ~B.st)) found.access[ST[i]]++
  }
  order()
}

const KEYS: Record<Exclude<Sort, 'title'>, (i: number) => number> = { st: (i) => ST[i], e: (i) => END[i], rel: (i) => REL[i], w: (i) => WAIT[i], id: (i) => ID[i], scan: pagesOf }
export function order() {
  const by = S.sort
  const compare = by === 'title'
    ? (a: number, b: number) => S.dir * (TITLE[a] < TITLE[b] ? -1 : TITLE[a] > TITLE[b] ? 1 : 0)
    : (a: number, b: number) => S.dir * (KEYS[by](a) - KEYS[by](b))
  found.list.sort((a, b) => compare(a, b) || a - b)
}

export const isFiltered = () => !!(S.q || S.st !== 7 || S.c >= 0 || S.t >= 0 || S.e || S.r || S.day >= 0 || S.cls || S.hid >= 0 || S.fl || S.w)
export const same = (a: Span | null, b: Span | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1]

let draw = () => {}
let openFile: (i: number) => void = () => {}
export const onChange = (next: () => void) => { draw = next }
export const onFile = (next: (i: number) => void) => { openFile = next }

export function set(change: Partial<Filters>, place?: string) {
  Object.assign(S, change)
  if ('r' in change && !('day' in change)) S.day = -1
  if ((change.day ?? -1) >= 0) S.r = null
  compute()
  draw()
  save()
  if (place) goTo($(place))
}

export function only(change: Partial<Filters>, place?: string) {
  set({ ...BLANK, ...change }, place)
  $<HTMLInputElement>('q').value = S.q
}

export const toggleAccess = (at: number) => set({ st: (S.st === 7 ? 1 << at : S.st ^ (1 << at)) || 7 })

export function go(spec: Spec, place = 'db') {
  if (spec.file) return openFile(byId.get(spec.file) ?? -1)
  if (spec.url) return void window.open(spec.url, '_blank', 'noopener')
  only({
    q: spec.q ?? '', c: spec.c ? countryAt[spec.c] ?? -1 : -1, t: spec.t ? themeAt[spec.t] ?? -1 : -1, hid: spec.h ? hiddenAt[spec.h] ?? -1 : -1,
    e: spec.e ?? null, r: spec.r ?? null, w: spec.w ?? null, fl: spec.fl ?? 0, day: spec.day ? A.releases.indexOf(spec.day) : -1,
    cls: spec.topic ? FACTS.topics.find(({ key }) => key === spec.topic)?.prefix ?? '' : '',
  }, place)
}

export function link(): string {
  const said = new URLSearchParams({ l: X.langs[S.lang][0] })
  const put = (key: string, value: string | number | undefined, when: unknown) => { if (when) said.set(key, String(value)) }
  put('n', S.night ? 1 : 0, S.chosen)
  put('q', S.q, S.q)
  put('st', S.st, S.st !== 7)
  put('c', C[S.c]?.k, S.c >= 0)
  put('t', T[S.t]?.k, S.t >= 0)
  put('e', S.e?.join('-'), S.e)
  put('r', S.r?.join('-'), S.r)
  put('d', A.releases[S.day], S.day >= 0)
  put('k', S.cls, S.cls)
  put('h', H[S.hid]?.k, S.hid >= 0)
  put('f', S.fl, S.fl)
  put('w', S.w?.join('-'), S.w)
  put('g', S.step, S.step)
  put('i', S.cur >= 0 ? idOf(S.cur) : '', S.cur >= 0)
  put('v', S.part, S.page && S.part > 1)
  put('p', S.page, S.page)
  return `#${said}`
}
export function save(isNew = false) {
  if (!isNew) return history.replaceState(history.state, '', link())
  history.scrollRestoration = 'manual'
  history.pushState({ own: true }, '', link())
}

let leaving: (() => void) | null = null
export function back(after = () => {}) {
  if (!history.state?.own) {
    save()
    return after()
  }
  leaving = after
  history.back()
}
export function hasLeft() {
  if (!history.state?.own) history.scrollRestoration = 'auto'
  if (!leaving) return false
  const after = leaving
  leaving = null
  save()
  after()
  return true
}

export function load() {
  const said = new URLSearchParams(location.hash.slice(1))
  const range = (key: string): Span | null => {
    const found = /^(\d{1,4})-(\d{1,4})$/.exec(said.get(key) ?? '')
    return found ? [+found[1], +found[2]] : null
  }
  const whole = (key: string) => Math.max(0, Math.floor(Number(said.get(key)) || 0))
  const lang = X.langs.findIndex(([code]) => code === (said.get('l') ?? navigator.language.slice(0, 2)))
  const english = X.langs.findIndex(([code]) => code === 'en')
  const night = said.get('n')
  Object.assign(S, BLANK, {
    lang: lang < 0 ? english : lang, chosen: night === '0' || night === '1', night: night ? night === '1' : dark.matches,
    q: said.get('q') ?? '', st: whole('st') & 7 || 7, c: countryAt[said.get('c') ?? ''] ?? -1, t: themeAt[said.get('t') ?? ''] ?? -1, hid: hiddenAt[said.get('h') ?? ''] ?? -1,
    e: range('e'), r: range('r'), w: range('w'), day: A.releases.indexOf(said.get('d') ?? ''), cls: said.get('k') ?? '', fl: whole('f') & 7,
    cur: byId.get(said.get('i') ?? '') ?? -1, part: whole('v') || 1, page: whole('p'), step: Math.min(X.find.items.length, whole('g')),
  })
  if (S.day >= 0) S.r = null
  if (S.cur < 0 || !(FL[S.cur] & SCANNED)) S.page = 0
  $<HTMLInputElement>('q').value = S.q
}

export function followDark(change: () => void) {
  dark.addEventListener('change', () => {
    if (S.chosen) return
    S.night = dark.matches
    change()
  })
}

export const yearOfDay = () => (S.day >= 0 ? relYear[S.day] : 0)
