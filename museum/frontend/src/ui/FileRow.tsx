import type { ReactNode } from 'react'
import type { ArchiveFile } from '@/museum/catalogue'
import { inAtlas } from '@/museum/words'
import { Hit } from './Hit'
import { ArchiveIcon } from './museum-icons'

type Props = { file: Pick<ArchiveFile, 'id' | 'title' | 'original'> & Partial<ArchiveFile>; atlas: string; number: string; words?: string[]; children?: ReactNode }

export function FileRow({ file, atlas, number, words = [], children }: Props) {
  const title = <Hit text={file.title} words={words} />
  const chips = [file.released?.slice(0, 4), file.access, file.pages && `${file.pages.toLocaleString('en')} pages`].filter(Boolean)
  return (
    <li className="rec rec--entry rec--index">
      <span className="rec__n" aria-hidden>{number}</span>
      <span className="rec__face" aria-hidden><span className="face face--icon"><ArchiveIcon /></span></span>
      <div className="rec__body">
        <h4 className="rec__title">{atlas ? <a className="rec__open" data-row="" href={inAtlas(atlas, { i: file.id })}>{title}</a> : title}</h4>
        {file.original && <p className="rec__by" lang="ja"><Hit text={file.original} words={words} /></p>}
        {children}
        {chips.length > 0 && <ul className="chips">{chips.map((chip) => <li key={chip} className="chip">{chip}</li>)}</ul>}
      </div>
    </li>
  )
}
