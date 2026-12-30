import { useEffect, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { CloseIcon, ImageIcon } from './icons'
import { TextField } from './kit'
import { SOFT } from './tones'

export type PictureDraft = { key: string; id?: string; file?: File; address: string; caption: string }

const ACCEPTED = 'image/jpeg,image/png,image/webp,image/tiff'

export function PicturePicker({ pictures, onChange }: { pictures: readonly PictureDraft[]; onChange: (pictures: PictureDraft[]) => void }) {
  const [isOver, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const made = useRef<string[]>([])
  useEffect(() => () => made.current.forEach((address) => URL.revokeObjectURL(address)), [])
  const add = (files: FileList | null) => {
    const fresh = [...(files ?? [])].filter((file) => ACCEPTED.includes(file.type) && file.type).map((file) => {
      const address = URL.createObjectURL(file)
      made.current.push(address)
      return { key: address, file, address, caption: '' }
    })
    if (fresh.length) onChange([...pictures, ...fresh])
  }
  return (
    <div className="picker">
      {pictures.length > 0 && (
        <ul className="editor-pictures">
          {pictures.map((picture, at) => (
            <li key={picture.key} className="editor-picture">
              <img src={picture.address} alt="" />
              <div className="editor-picture__row">
                <TextField label="Caption" name={`caption-${at}`} value={picture.caption} onChange={(caption) => onChange(pictures.map((one, n) => (n === at ? { ...one, caption } : one)))} />
                <GlassButton size="md" className="w-10 !px-0 mb-1" aria-label={`Remove picture ${at + 1}`} title="Remove" onClick={() => onChange(pictures.filter((_, n) => n !== at))}><CloseIcon /></GlassButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div
        className="mb-drop" data-active={isOver}
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files) }}
      >
        <ImageIcon className="mb-drop__icon" />
        <GlassButton size="md" material="tinted" className={SOFT} onClick={() => input.current?.click()}>Choose pictures</GlassButton>
        <input ref={input} type="file" accept={ACCEPTED} multiple hidden onChange={(event) => { add(event.target.files); event.target.value = '' }} />
      </div>
    </div>
  )
}
