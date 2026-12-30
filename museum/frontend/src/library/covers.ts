import type { LibraryBook } from './user-library'

const WIDTHS = [160, 320, 640, 1200]
const USUAL = 320

export const USUAL_SHAPE = 2 / 3

export const artOf = ({ file }: LibraryBook) => file.cover

const coverPath = (book: LibraryBook, width: number) => `/api/v1/library/${book.id}/cover/${width}?v=${artOf(book)!.version}`

export function picturesOf(book: LibraryBook) {
  const { width } = artOf(book)!
  const wide = WIDTHS.filter((_, at) => at === 0 || WIDTHS[at - 1]! < width)
  return { src: coverPath(book, USUAL), srcSet: wide.map((size) => `${coverPath(book, size)} ${Math.min(size, width)}w`).join(', ') }
}
