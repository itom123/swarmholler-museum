import { useRef, useState, type DragEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { toast } from '@/app/toast'
import { moved, type PictureDraft } from '@/museum/draft'
import { landing, useDrag } from './drag'
import { GrowText, ItemMenu } from './EditRow'
import { ImageIcon, PlusIcon } from './icons'

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/tiff']

type Props = { pictures: PictureDraft[]; onChange: (pictures: PictureDraft[]) => void; onRemove: (at: number, name: string) => void }

export function PicturePicker({ pictures, onChange, onRemove }: Props) {
  const [isOver, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const at = (key: string) => pictures.findIndex((one) => one.key === key)
  const drag = useDrag((from, to, isAfter) => onChange(moved(pictures, at(from), landing(at(from), at(to), isAfter))), 'x')
  const add = (files: FileList | null) => {
    const given = [...(files ?? [])]
    const fresh = given.filter((file) => ACCEPTED.includes(file.type)).map((file) => {
      const address = URL.createObjectURL(file)
      return { key: address, file, address, caption: '' }
    })
    if (fresh.length < given.length) toast.error('Use JPEG, PNG, WebP or TIFF pictures.')
    if (fresh.length) onChange([...pictures, ...fresh])
  }
  const withFiles = (event: DragEvent, act: () => void) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    act()
  }
  const choose = <GlassButton size="md" icon={<PlusIcon />} iconPosition="start" onClick={() => input.current?.click()}>Add pictures</GlassButton>
  return (
    <div
      className="pictures" data-active={isOver || undefined}
      onDragOver={(event) => withFiles(event, () => setOver(true))}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(event) => withFiles(event, () => { setOver(false); add(event.dataTransfer.files) })}
    >
      {pictures.length ? choose : <div className="mb-drop" data-active={isOver}><ImageIcon className="mb-drop__icon" />{choose}</div>}
      <input ref={input} type="file" accept={ACCEPTED.join(',')} multiple hidden onChange={(event) => { add(event.target.files); event.target.value = '' }} />
      {pictures.length > 0 && (
        <ul className="tiles">
          {pictures.map((picture, n) => {
            const name = `picture ${n + 1}`
            const to = (place: number) => () => onChange(moved(pictures, n, place))
            return (
              <li key={picture.key} className="tile" {...drag.target(picture.key)}>
                <div className="tile__stand" {...drag.handle(picture.key)}><img src={picture.address} alt={picture.file?.name ?? ''} loading="lazy" decoding="async" draggable={false} /></div>
                <div className="tile__row">
                  <GrowText label={`Caption of ${name}`} name={`caption-${n}`} value={picture.caption} placeholder="Caption" onChange={(caption) => onChange(pictures.map((one) => (one === picture ? { ...one, caption } : one)))} />
                  <ItemMenu
                    name={name} onRemove={() => onRemove(n, picture.caption || `Picture ${n + 1}`)}
                    moves={[
                      n > 0 && { label: 'Use as cover', onSelect: to(0) },
                      n > 0 && { label: 'Move earlier', onSelect: to(n - 1) },
                      n < pictures.length - 1 && { label: 'Move later', onSelect: to(n + 1) },
                    ]}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
