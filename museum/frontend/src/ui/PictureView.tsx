import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { openOver, type Over } from '@/app/over'
import type { Entry } from '@/museum/catalogue'
import { addressesOf } from './Art'
import { CloseIcon } from './icons'
import { pinch, zoomAround } from './pinch'

const ZOOM = { least: 1, most: 5, close: 2.5 }
const SHARP = 1.2

type Props = { entry: Entry; start: number; onShow: (at: number) => void; onClose: () => void }

function zoomable(page: HTMLElement, onZoom: (zoom: number) => void) {
  const now = () => Number(page.style.getPropertyValue('--zoom') || 1)
  pinch(page, {
    ...ZOOM, now,
    set: (zoom, point) => {
      zoomAround(page, page.querySelector('img')!, point, () => page.style.setProperty('--zoom', String(zoom)))
      onZoom(zoom)
    },
  })
}

export function PictureView({ entry, start, onShow, onClose }: Props) {
  const { pictures } = entry
  const dialog = useRef<HTMLDialogElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const over = useRef<Over | null>(null)
  const here = useRef(start)
  const [at, setAt] = useState(start)
  const [isClose, setClose] = useState(false)
  const close = () => over.current?.close()
  const show = (next: number, behavior: ScrollBehavior = 'instant') => track.current!.scrollTo({ left: next * track.current!.clientWidth, behavior })

  useLayoutEffect(() => {
    dialog.current!.showModal()
    over.current = openOver(onClose)
    const pages = [...track.current!.children] as HTMLElement[]
    for (const page of pages) zoomable(page, (zoom) => setClose(zoom > SHARP))
    const size = new ResizeObserver(() => show(here.current))
    size.observe(track.current!)
    return () => {
      size.disconnect()
      over.current?.drop()
    }
  }, [])

  useEffect(() => {
    onShow(at)
    setClose(false)
    const page = track.current!.children[at] as HTMLElement
    return () => { page.style.removeProperty('--zoom') }
  }, [at])

  const onScroll = () => {
    const { scrollLeft, clientWidth } = track.current!
    const next = Math.max(0, Math.min(pictures.length - 1, Math.round(scrollLeft / clientWidth)))
    if (Math.abs(scrollLeft - next * clientWidth) > clientWidth / 4 || next === here.current) return
    here.current = next
    setAt(next)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    show(at + by, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth')
  }
  return (
    <dialog ref={dialog} className="picture-view" aria-label={`Pictures of ${entry.title}`} onCancel={(event) => { event.preventDefault(); close() }} onClose={close} onKeyDown={onKeyDown}>
      <div ref={track} className="picture-view__track" onScroll={onScroll}>
        {pictures.map((picture, page) => (
          <div key={picture.id} className="picture-view__page" inert={page !== at}>
            {Math.abs(page - at) < 2 && (
              <img {...addressesOf(picture)} sizes={isClose && page === at ? '250vw' : '100vw'} alt={picture.caption || entry.title} draggable={false}
                style={{ '--shape': picture.width / picture.height, '--tint': `#${picture.tint}` } as CSSProperties} width={picture.width} height={picture.height} decoding="async" />
            )}
          </div>
        ))}
      </div>
      <div className="picture-view__top">
        {pictures.length > 1 && <span className="picture-view__count" aria-live="polite">{at + 1} / {pictures.length}</span>}
        <GlassButton size="md" className="w-10 !px-0" aria-label="Close" title="Close" onClick={close}><CloseIcon /></GlassButton>
      </div>
      {pictures[at]?.caption && <p className="picture-view__caption">{pictures[at].caption}</p>}
    </dialog>
  )
}
