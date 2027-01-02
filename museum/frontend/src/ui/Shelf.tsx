import { A } from '@/app/router'
import { useCatalogue, type Entry, type Linked } from '@/museum/catalogue'
import { addressOf, underline } from '@/museum/words'
import { Art } from './Art'

const SIZES = { works: '(max-width: 767px) 160px, (max-width: 1023px) 18vw, 200px', exhibitions: '(max-width: 767px) 80vw, 340px' }

export const unnumbered = (entries: readonly Entry[]): Linked[] => entries.map((entry) => ({ entry, number: '' }))

export function Shelf({ items, whole = false, besides }: { items: readonly Linked[]; whole?: boolean; besides?: string }) {
  const catalogue = useCatalogue()!
  const look = ['exhibition', 'archive'].includes(items[0]?.entry.kind ?? '') ? 'exhibitions' : 'works'
  return (
    <ul className={`shelf shelf--${look}`} data-whole={whole || undefined}>
      {items.map(({ entry, number }) => {
        const to = addressOf(entry)
        const under = underline(entry, catalogue, besides)
        return (
          <li key={entry.id}>
            <div className="shelf__stand"><Art as={A} to={to} entry={entry} sizes={SIZES[look]} tabIndex={-1} aria-hidden /></div>
            <A className="caption" to={to} data-row="">
              <span className="caption__title">{number && <span className="shelf__number">{number}</span>}{entry.title}</span>
              {under && <span className="caption__by">{under}</span>}
            </A>
          </li>
        )
      })}
    </ul>
  )
}
