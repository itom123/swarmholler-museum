import { C, FACTS, H, SCAN, ST, T, TITLE, X, rowC, type Four } from './data.ts'
import { HUE, css } from './dom.ts'
import { S } from './state.ts'

export const L = (four: readonly string[]) => four[S.lang]
export const code = () => X.langs[S.lang][0]
export const isEnglish = () => code() === 'en'
export const number = (n: number) => n.toLocaleString(code())

const plain = (key: string, value: number) => /^[yab]/.test(key) || Math.abs(value) < 1000
export function fill(text: string, facts: Record<string, unknown> = FACTS): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = facts[key]
    return typeof value === 'number' ? (plain(key, value) ? String(value) : number(value)) : String(value ?? '')
  })
}
export const say = (four: Four) => fill(L(four), { ...FACTS, y26_n: number(FACTS.y26_n) })

export const files = (n: number) => (isEnglish() ? `${number(n)} ${n === 1 ? 'file' : 'files'}` : number(n) + L(X.ui.files))
export const year = (y: number) => (isEnglish() ? String(y) : y + L(X.ui.year))
export const years = (n: number) => (isEnglish() ? `${n} ${n === 1 ? 'year' : 'years'}` : n + L(X.ui.year))
export const range = ([from, to]: readonly [number, number]) => (from === to ? year(from) : `${from}–${year(to)}`)
export const share = (part: number, all: number) => `${(all ? (100 * part) / all : 0).toLocaleString(code(), { maximumFractionDigits: 1 })}%`
export const accessLines = (counts: readonly number[]) => counts.map((n, at) => `${L(X.status[at])}  ${number(n)}`)
export const month = (m: number) => (m ? `${1900 + Math.floor((m - 1) / 12)}.${String(((m - 1) % 12) + 1).padStart(2, '0')}` : '')

type Named = { ja: string; zh: string; en: string; ko: string }
const nameOf = (one: Named) => L([one.ja, one.zh, one.en, one.ko])
export const nameC = (at: number) => nameOf(C[at])
export const nameT = (at: number) => nameOf(T[at])
export const nameH = (at: number) => nameOf(H[at])
export const hueC = (at: number) => HUE[C[at].g] ?? css('--ink')
export const hueOf = (i: number) => {
  const groups = rowC(i).map((at) => C[at].g)
  return ['cn', 'kr', 'ru', 'us'].find((one) => groups.includes(one)) ?? ''
}
export const translated = (i: number) => (S.lang ? SCAN.get(i)?.t[S.lang - 1] ?? '' : '')
export const titleOf = (i: number) => translated(i) || TITLE[i]
export const accessOf = (i: number) => L(X.status[ST[i]])
