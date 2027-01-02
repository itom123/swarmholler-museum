import { dayStamp, monthStamp } from '@/library/time'
import type { Catalogue, Entry, Kind } from './catalogue'

export const KIND: Record<Kind, { one: string; many: string; list: string; add: string; edit: string; none: string }> = {
  work: { one: 'Work', many: 'Works', list: '/works', add: 'New work', edit: 'Edit work', none: 'No works yet' },
  exhibition: { one: 'Exhibition', many: 'Exhibitions', list: '/exhibitions', add: 'New exhibition', edit: 'Edit exhibition', none: 'No exhibitions yet' },
  artist: { one: 'Artist', many: 'Artists', list: '/artists', add: 'New artist', edit: 'Edit artist', none: 'No artists yet' },
  space: { one: 'Space', many: 'Spaces', list: '/spaces', add: 'New space', edit: 'Edit space', none: 'No spaces yet' },
  archive: { one: 'Archive', many: 'Archives', list: '/archives', add: 'New archive', edit: 'Edit archive', none: 'No archives yet' },
}

export const addressOf = (entry: Entry) => `/${entry.kind}/${entry.id}`
export const inAtlas = (atlas: string, said: Record<string, string> = {}) => `/atlas/${atlas}#${new URLSearchParams({ l: 'en', ...said })}`

export function when(date: string | undefined): string {
  if (!date) return ''
  const [year, month, day] = date.split('-').map(Number)
  if (!month) return date
  const at = new Date(year, month - 1, day || 1).getTime()
  return day ? dayStamp(at) : monthStamp(at)
}

export const span = (from?: string, to?: string) => [...new Set([when(from), when(to)])].filter(Boolean).join(' – ')
export const joined = (parts: readonly (string | undefined)[]) => parts.filter(Boolean).join(' · ')
export const life = ({ born, died }: Record<string, string>) => (born && died ? `${born} – ${died}` : born ? `b. ${born}` : died ? `d. ${died}` : '')
export const place = ({ city, country }: Record<string, string>) => [city, country].filter(Boolean).join(', ')

export function sizeOf({ height, width, depth }: Record<string, string>): string {
  const sides = [height, width, depth].filter(Boolean)
  return sides.length ? `${sides.join(' × ')} cm` : ''
}

export function shapeOf({ height, width }: Record<string, string>): number {
  const shape = Number(width) / Number(height)
  return shape > 0 && Number.isFinite(shape) ? Math.min(4, Math.max(0.25, shape)) : 1
}

export function underline(entry: Entry, catalogue: Catalogue, besides = ''): string {
  const names = (kind: Kind) => catalogue.linked(entry.id, kind).filter((one) => one.entry.id !== besides).map((one) => one.entry.title).join(', ')
  if (entry.kind === 'work') return joined([names('artist'), entry.details.year])
  if (entry.kind === 'exhibition') return joined([names('space'), span(entry.details.from, entry.details.to)])
  if (entry.kind === 'artist') return joined([life(entry.details), entry.details.place])
  if (entry.kind === 'archive') return joined([entry.details.keeper, span(entry.details.from, entry.details.to)])
  return joined([entry.details.form, place(entry.details)])
}

export function clock(seconds: number): string {
  const whole = Math.floor(seconds)
  const [hours, minutes] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60]
  const tail = String(whole % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`
}

export const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
