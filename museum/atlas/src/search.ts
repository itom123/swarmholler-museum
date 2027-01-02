import { A, BUN, C, CF, CO, H, HI, HT, N, SCAN, T, TH, TITLE, X, idOf, late } from './data.ts'

type Named = { k: string; g?: string; ja: string; zh: string; en: string; ko: string }

export const norm = (text: string) => text.normalize('NFKC').toLowerCase()
let titles: string[] | null = null
const inside: { notes: string[]; contents: string[] } = { notes: [], contents: [] }
const cache = new Map<string, Uint8Array>()

const titleTexts = () => (titles ??= TITLE.map((title, i) => `${norm(title)} ${norm(BUN[i])} ${idOf(i)} ${norm(SCAN.get(i)?.t.join(' ') ?? '')}`))

export function learn(part: 'notes' | 'contents') {
  for (const [i, text] of Object.entries(late[part] ?? {})) inside[part][+i] = norm(text)
  cache.clear()
}

const japanese = (one: Named, isTheme: boolean) => X.words[one.k] ?? (isTheme ? [] : one.ja.split(/[・（）／]/).filter((part) => part.length > 1).map(norm))

export function hitsOf(token: string): Uint8Array {
  const known = cache.get(token)
  if (known) return known
  const isLatin = /^[\x00-\x7f]+$/.test(token)
  const fits = (one: Named) => (['ja', 'zh', 'en', 'ko'] as const).some((tongue) => {
    const label = norm(one[tongue]) + (tongue === 'en' && X.alias[one.k] && one.g ? ` ${X.alias[one.k]}` : '')
    if (!isLatin) return token.length > 1 && label.includes(token)
    return label === token || label.split(/[^a-z']+/).some((word) => word && (word === token || (token.length > 3 && word.startsWith(token))))
  })
  const words = new Set([token])
  const add = (one: Named, isTheme = false) => japanese(one, isTheme).forEach((word) => words.add(word))
  const countries = new Set<number>()
  let [themes, hidden] = [0, 0]
  C.forEach((one, at) => { if (fits(one)) { countries.add(at); add(one) } })
  T.forEach((one, at) => { if (fits(one)) { themes |= 1 << at; add(one, true) } })
  H.forEach((one, at) => { if (fits(one)) { hidden |= 1 << at; add(one) } })
  const list = [...words]
  const has = (text: string | undefined) => !!text && list.some((word) => text.includes(word))
  const named = titleTexts()
  const out = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    let ok = has(named[i]) || (TH[i] & themes) !== 0 || ((HT[i] | HI[i]) & hidden) !== 0
    if (!ok && countries.size) for (let j = CO[i]; j < CO[i + 1] && !ok; j++) ok = countries.has(CF[j])
    out[i] = ok || has(inside.notes[i]) || has(inside.contents[i]) ? 1 : 0
  }
  if (cache.size > 40) cache.clear()
  cache.set(token, out)
  return out
}

export const classesIn = (path: string) => Uint8Array.from(A.classes, (name) => (!path || name === path || name.startsWith(`${path}/`) ? 1 : 0))
