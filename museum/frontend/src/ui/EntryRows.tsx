import type { ReactNode } from 'react'
import { A } from '@/app/router'
import { useCatalogue, type Entry } from '@/museum/catalogue'
import { addressOf, underline } from '@/museum/words'
import { Art } from './Art'
import { Avatar, Rows } from './kit'
import { ArchiveIcon, ExhibitionIcon, FrameIcon, SpaceIcon } from './museum-icons'

const ICON = { work: FrameIcon, exhibition: ExhibitionIcon, space: SpaceIcon, archive: ArchiveIcon }

export function EntryFace({ entry }: { entry: Entry }) {
  if (entry.pictures.length) return <span className="face"><Art entry={entry} sizes="72px" /></span>
  if (entry.kind === 'artist') return <Avatar name={entry.title} size={40} />
  const Icon = ICON[entry.kind]
  return <span className="face face--icon" aria-hidden><Icon /></span>
}

export function EntryRows({ entries, value }: { entries: readonly Entry[]; value?: (entry: Entry) => ReactNode }) {
  const catalogue = useCatalogue()!
  return (
    <Rows>
      {entries.map((entry) => {
        const under = underline(entry, catalogue)
        return (
          <A key={entry.id} className="row entry-row" to={addressOf(entry)} data-row="">
            <span className="entry-row__main">
              <EntryFace entry={entry} />
              <span className="entry-row__text">
                <span className="row__label">{entry.title}</span>
                {under && <span className="entry-row__under">{under}</span>}
              </span>
            </span>
            <span className="row__value">{value?.(entry)}</span>
          </A>
        )
      })}
    </Rows>
  )
}
