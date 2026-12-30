export type Art = { width: number; height: number; tint: string; version: string }

export type LibraryBook = {
  id: string
  kind: string
  title: string
  authors: string[]
  year: string
  isbn: string | null
  doi: string | null
  language: string
  subjects: string[]
  keywords: string[]
  coverHue: number
  file: { cover: Art | null }
  address: string
}
export type TypedBook = { id: string; itemId: null; kind: 'book'; coverHue: number; title: string; authors: string[] }
export type Book = LibraryBook | TypedBook

export const normalizeUploadText = (value: unknown): string =>
  String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export const isArrival = (book: Book): book is TypedBook => 'itemId' in book
export const labelOf = (book: Book): { title: string; authors: readonly string[] } => book
export const indexed = (book: LibraryBook) => ({ name: book.title, meta: book })
