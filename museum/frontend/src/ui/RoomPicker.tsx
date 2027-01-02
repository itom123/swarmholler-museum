import { useRef } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { useCatalogue, type RoomRow } from '@/museum/catalogue'
import { moved } from '@/museum/draft'
import { counted } from '@/museum/words'
import { ItemMenu } from './EditRow'
import { GlassField } from './GlassField'
import { PlusIcon } from './icons'

type Props = { rooms: RoomRow[]; onChange: (rooms: RoomRow[]) => void; onRemove: (at: number, name: string) => void; error: string | null }

export function RoomPicker({ rooms, onChange, onRemove, error }: Props) {
  const folders = useCatalogue()!.rooms
  const list = useRef<HTMLUListElement>(null)
  const add = () => {
    const folder = folders.find((name) => !rooms.some((row) => row.folder === name)) ?? folders[0]!
    onChange([...rooms, { id: crypto.randomUUID(), label: '', folder }])
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus())
  }
  return (
    <div className="picker">
      {folders.length > 0 && <GlassButton size="md" icon={<PlusIcon />} iconPosition="start" onClick={add}>Add room</GlassButton>}
      {error && <p className="fld__error" role="alert">{error}</p>}
      <ul ref={list} className="items">
        {rooms.map((row, at) => {
          const name = row.label.trim() || `room ${at + 1}`
          const change = (part: Partial<RoomRow>) => onChange(rooms.map((one) => (one === row ? { ...one, ...part } : one)))
          return (
            <li key={row.id} className="item item--room">
              <GlassField size="md" name={`room-name-${row.id}`} aria-label={`Name of room ${at + 1}`} placeholder="Room name" autoComplete="off" clearable={false} className="w-full" value={row.label} onValueChange={(label: string) => change({ label })} />
              <GlassSelect
                className="item__folder" label={<span className="visually-hidden">Folder for {name}</span>} value={row.folder} placeholder={row.folder}
                options={folders.map((folder) => ({ value: folder, label: folder }))} onValueChange={(folder) => { if (folder) change({ folder }) }}
              />
              <span className="item__count">{row.works?.length ? counted(row.works.length, 'work', 'works') : ''}</span>
              <ItemMenu
                name={name} onRemove={() => onRemove(at, row.label || name)}
                moves={[at > 0 && { label: 'Move up', onSelect: () => onChange(moved(rooms, at, at - 1)) }, at < rooms.length - 1 && { label: 'Move down', onSelect: () => onChange(moved(rooms, at, at + 1)) }]}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
