import type { ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import type { Book, LibraryBook } from '@/library/user-library'
import { labelOf } from '@/library/user-library'
import { Cover } from './Cover'
import { Hit } from './Hit'
import { ExternalIcon } from './icons'
import { INK } from './tones'

type Props = { book: Book | null; address?: string; year?: string; number: string; words?: string[]; children?: ReactNode; side?: ReactNode }

const BOOK_KIND: Record<string, string> = { journal: 'Journal article', document: 'Document', media: 'Media', image: 'Image' }
export const isInLibrary = (book: Book | null): book is LibraryBook => !!book && 'file' in book

export function BookRow({ book, address, year, number, words = [], children, side }: Props) {
  const { title, authors } = book ? labelOf(book) : { title: 'Private in the library', authors: [] }
  const outside = address ? { href: address, target: '_blank', rel: 'noopener' } : null
  const kind = book && BOOK_KIND[book.kind]
  const shown = <Hit text={title} words={words} />
  return (
    <li className="rec rec--mylib">
      <span className="rec__n" aria-hidden>{number}</span>
      {book && outside ? <Cover as="a" {...outside} book={book} sizes="56px" small className="rec__book" tabIndex={-1} aria-hidden /> : <span className="rec__book">{book && <Cover book={book} sizes="56px" small />}</span>}
      <div className="rec__body">
        <h4 className="rec__title">{outside ? <a className="rec__open" data-row="" {...outside}>{shown}</a> : shown}</h4>
        {authors.length > 0 && <p className="rec__by"><Hit text={authors.join(' · ')} words={words} /></p>}
        {children}
        {(kind || year) && (
          <ul className="chips">
            {kind && <li className="chip">{kind}</li>}
            {year && <li className="chip">{year}</li>}
          </ul>
        )}
      </div>
      <div className="rec__side">
        {side ?? (outside && <GlassButton asChild size="md" material="tinted" className={INK} icon={<ExternalIcon />} iconPosition="start"><a {...outside}>Open</a></GlassButton>)}
      </div>
    </li>
  )
}
