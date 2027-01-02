export type Four = [string, string, string, string]
export type Spec = { q?: string; c?: string; t?: string; h?: string; topic?: string; e?: [number, number]; r?: [number, number]; w?: [number, number]; fl?: number; day?: string; file?: string; url?: string }
type Named = { k: string; ja: string; zh: string; en: string; ko: string }
type Country = Named & { g: string; lat: number; lon: number }
type Scan = { i: number; f: [number, number][]; t: [string, string, string]; s: [string, string, string] | null }
type Facts = Record<string, number | string> & {
  pages: number
  jacar: number
  wait_median: number
  newest_pages: number
  y26_n: number
  topics: { key: string; prefix: string; n: number; st: number[]; pct: number }[]
  hidden: { k: string; t: number; s: number }[]
  partner_years: Record<'total' | 'us' | 'cn' | 'kr' | 'ru', number[]>
}
type Packed = Record<'id' | 'rel' | 'st' | 's' | 'e' | 'w' | 'cls' | 'off' | 'fl' | 'cn' | 'cf' | 'th' | 'ht' | 'hi' | 'land' | 'titles' | 'bun', string>
type Atlas = Packed & { n: number; facts: Facts; releases: string[]; classes: string[]; offices: string[]; countries: Country[]; themes: Named[]; hidden: Named[]; scans: Scan[]; jref: Record<string, string> }
type Item = { k: string; t: Four; b: Four; a: Four; go: Spec; up: Four; down: Four; nodes: Four[]; acts: Spec[]; tokyo: Four; seoul: Four; missing: Four; year: number; before: string; after: string }
type Event = { d: string; m?: number; n: Four; j?: string; k?: number; hot?: number; s?: number; go: Spec }
type Text = {
  langs: [string, string][]
  status: Four[]
  statusNote: Four[]
  ui: Record<string, Four>
  hero: Record<string, Four>
  net: Record<string, Four> & { regions: Four[] }
  find: { h: Four; p: Four; items: Item[] }
  db: { h: Four; page: Four; cols: Record<string, Four>; only: Record<string, Four> }
  card: Record<string, Four> & { why: Record<string, Four> }
  key: { use: Record<string, Four> }
  src: { method: Four[] }
  tour: Record<string, Four>
  read: Record<string, Four>
  topics: Record<string, Four>
  short: Record<string, Four>
  alias: Record<string, string>
  words: Record<string, string[]>
  paints: Record<string, string>
  presets: { n: Four; f: Spec }[]
  events: Event[]
  sources: [string, string][]
  sites: Record<'official' | 'jacar' | 'frus', string>
  frus: { y: [number, number]; c: string[]; t: string[]; v: string; n: string }[]
}
type About = { id: string; title: string; scans: boolean }
export type Shapes = { bytes: number; shapes: number[] }[]

const name = location.pathname.split('/')[2] ?? ''
export const base = `/api/v1/archives/${name}`
const forever = new Promise<never>(() => {})

export async function ask<T>(path: string): Promise<T> {
  const answer = await fetch(base + path)
  if (answer.status === 401) {
    location.replace(`/?${new URLSearchParams({ next: location.pathname + location.hash })}`)
    return forever
  }
  if (!answer.ok) throw new Error(String(answer.status))
  return answer.json()
}

const waiting = document.getElementById('wait')!
const SAID = {
  ja: ['読み込み中', 'データを読み込めなかった。ページを再読み込みしてください。'],
  zh: ['正在载入', '数据未能载入。请刷新页面。'],
  ko: ['불러오는 중', '데이터를 불러오지 못했습니다. 페이지를 새로 고치세요.'],
  en: ['Opening', 'The data did not load. Load the page again.'],
}
const tongue = new URLSearchParams(location.hash.slice(1)).get('l') ?? navigator.language.slice(0, 2)
const said = SAID[tongue as keyof typeof SAID] ?? SAID.en
waiting.textContent = said[0]

const loaded = await Promise.all([ask<About>(''), ask<Atlas>('/atlas.json'), ask<Text>('/text.json')]).catch(() => {
  waiting.textContent = said[1]
  return forever
})
waiting.remove()
export const [about, A, X] = loaded

type Numbers = { new (buffer: ArrayBuffer): { length: number } }
function unpack<T extends Numbers>(text: string, Form: T) {
  return new Form(Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer) as InstanceType<T>
}

export function unfront(text: string): string[] {
  let before = ''
  return text.split('\n').map((line) => (before = before.slice(0, line.charCodeAt(0) - 48) + line.slice(1)))
}

export const N = A.n
export const ID = unpack(A.id, Uint32Array)
export const REL = unpack(A.rel, Uint8Array)
export const ST = unpack(A.st, Uint8Array)
export const START = unpack(A.s, Uint16Array)
export const END = unpack(A.e, Uint16Array)
export const WAIT = unpack(A.w, Int8Array)
export const CLS = unpack(A.cls, Uint16Array)
export const OFF = unpack(A.off, Uint16Array)
export const FL = unpack(A.fl, Uint8Array)
export const CF = unpack(A.cf, Uint8Array)
export const TH = unpack(A.th, Uint32Array)
export const HT = unpack(A.ht, Uint16Array)
export const HI = unpack(A.hi, Uint16Array)
export const LAND = unpack(A.land, Int16Array)
export const TITLE = unfront(A.titles)
export const BUN = unfront(A.bun)

const many = unpack(A.cn, Uint8Array)
export const CO = new Uint32Array(N + 1)
export const EY = new Int16Array(N)
export const RY = new Int16Array(N)
export const PER = new Int8Array(N)
export const relYear = A.releases.map((day) => +day.slice(0, 4))
for (let i = 0; i < N; i++) {
  CO[i + 1] = CO[i] + many[i]
  EY[i] = END[i] ? 1900 + Math.floor((END[i] - 1) / 12) : 0
  RY[i] = relYear[REL[i]]
  PER[i] = EY[i] < 1940 ? -1 : Math.min(9, Math.max(0, Math.floor((EY[i] - 1945) / 5)))
}

export const SCAN = new Map(A.scans.map((scan) => [scan.i, scan]))
export const idOf = (i: number) => String(ID[i]).replace(/^(\d{3})/, '$1-')
export const byId = new Map(Array.from({ length: N }, (_, i) => [idOf(i), i]))
export const C = A.countries
export const T = A.themes
export const H = A.hidden
const places = (list: readonly Named[]): Record<string, number> => Object.fromEntries(list.map((one, at) => [one.k, at]))
export const countryAt = places(C)
export const themeAt = places(T)
export const hiddenAt = places(H)
export const FACTS: Facts = Object.assign({ us0: A.facts.partner_years.us[0] }, A.facts)
export const PERIODS = ['1945–49', '50–54', '55–59', '60–64', '65–69', '70–74', '75–79', '80–84', '85–89', '1990–']
export const SCANNED = 4

export const rowC = (i: number) => Array.from(CF.subarray(CO[i], CO[i + 1]))
export const rowT = (i: number) => T.map((_, at) => at).filter((at) => (TH[i] >>> at) & 1)
export const pagesOf = (i: number) => SCAN.get(i)?.f.reduce((all, [pages]) => all + pages, 0) ?? 0
export const sum = (counts: readonly number[]) => counts[0] + counts[1] + counts[2]
export const perRange = (at: number): [number, number] => (at === 9 ? [1990, 2026] : [1945 + at * 5, 1949 + at * 5])

export const late: { notes: Record<string, string> | null; contents: Record<string, string> | null } = { notes: null, contents: null }
