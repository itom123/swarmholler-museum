import { useCallback, useState, type ComponentPropsWithoutRef, type CSSProperties, type ElementType } from 'react'
import { pictureAt, type Entry, type Picture } from '@/museum/catalogue'
import { shapeOf } from '@/museum/words'

const WIDTHS = [160, 320, 640, 1200, 2400]
const USUAL = 640

type Own<T extends ElementType> = { as?: T; entry: Entry; picture?: Picture; sizes: string; eager?: boolean; className?: string }
type Props<T extends ElementType> = Own<T> & Omit<ComponentPropsWithoutRef<T>, keyof Own<T>>

const widthsOf = (picture: Picture) => WIDTHS.filter((_, at) => at === 0 || WIDTHS[at - 1]! < picture.width)
export const addressesOf = (picture: Picture) => ({ src: pictureAt(picture, USUAL), srcSet: widthsOf(picture).map((width) => `${pictureAt(picture, width)} ${Math.min(width, picture.width)}w`).join(', ') })

function Print({ picture, sizes, eager }: { picture: Picture; sizes: string; eager: boolean }) {
  const [isShown, setShown] = useState(false)
  const ref = useCallback((image: HTMLImageElement | null) => { if (image?.complete && image.naturalWidth) setShown(true) }, [])
  return (
    <img
      ref={ref} className="cover__art" data-shown={isShown || undefined} alt="" decoding="async" draggable={false}
      {...addressesOf(picture)}
      sizes={sizes} width={picture.width} height={picture.height} loading={eager ? 'eager' : 'lazy'} onLoad={() => setShown(true)}
    />
  )
}

export function Art<T extends ElementType = 'span'>({ as, entry, picture = entry.pictures[0], sizes, eager = false, className = '', ...rest }: Props<T>) {
  const Host: ElementType = as ?? 'span'
  const shape = picture ? picture.width / picture.height : entry.kind === 'exhibition' || entry.kind === 'archive' ? 1.5 : shapeOf(entry.details)
  const look = { '--shape': shape, ...(picture && { '--tint': `#${picture.tint}` }) } as CSSProperties
  return (
    <Host className={`cover art ${className}`} style={look} data-kind={entry.kind} {...(picture ? { 'data-art': '' } : { 'data-blank': '' })} {...rest}>
      {picture ? <Print key={picture.id} picture={picture} sizes={sizes} eager={eager} /> : <span className="art__title" aria-hidden dir="auto">{entry.title}</span>}
    </Host>
  )
}
