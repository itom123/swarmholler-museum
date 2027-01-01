import { useRef } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { useCatalogue, type RoomRow } from '@/museum/catalogue'
import { GlassField } from './GlassField'
import { ArrowRightIcon, CloseIcon, PlusIcon } from './icons'

type Props = { rooms: RoomRow[]; onChange: (rows: RoomRow[]) => void; error: string | null }

export function RoomPicker({ rooms, onChange, error }: Props) {
  const folders = useCatalogue()!.rooms
  const picker = useRef<HTMLDivElement>(null)
  const focus = (at: number) => requestAnimationFrame(() => {
    const root = picker.current
    const field = root?.querySelectorAll<HTMLInputElement>('input[name^="room-name-"]')[at]
    const target = field ?? root?.querySelector<HTMLButtonElement>('.room-picker__add')
    target?.focus()
  })
  const add = () => {
    const folder = folders.find((name) => !rooms.some((row) => row.folder === name)) ?? folders[0]
    onChange([...rooms, { id: crypto.randomUUID(), label: '', folder }])
    focus(rooms.length)
  }
  const move = (at: number, by: number) => {
    const next = rooms.slice()
    next.splice(at + by, 0, ...next.splice(at, 1))
    onChange(next)
    if (at + by === 0 || at + by === rooms.length - 1) focus(at + by)
  }
  const remove = (at: number) => {
    onChange(rooms.filter((_, n) => n !== at))
    focus(Math.min(at, rooms.length - 2))
  }
  if (!folders.length && !rooms.length) return null
  return (
    <div className="picker room-picker" role="group" aria-label="3D rooms" ref={picker}>
      <span className="fld__label">3D rooms</span>
      {rooms.map((row, at) => {
        const name = row.label.trim() || `room ${at + 1}`
        const change = (part: Partial<RoomRow>) => onChange(rooms.map((one, n) => n === at ? { ...one, ...part } : one))
        return (
          <div key={row.id} className="room-picker__row">
            <GlassField size="lg" name={`room-name-${row.id}`} aria-label={`Room ${at + 1} name`} placeholder="Room name" clearable={false} className="w-full" value={row.label} onValueChange={(label: string) => change({ label })} />
            <GlassSelect className="w-full" label={<span className="visually-hidden">Folder for {name}</span>} value={row.folder} placeholder={row.folder}
              options={folders.map((folder) => ({ value: folder, label: folder }))} onValueChange={(folder) => { if (folder) change({ folder }) }} />
            <div className="panel__actions">
              <GlassButton size="md" className="w-10 !px-0" aria-label={`Move ${name} up`} title="Move up" disabled={!at} onClick={() => move(at, -1)}><ArrowRightIcon className="-rotate-90" /></GlassButton>
              <GlassButton size="md" className="w-10 !px-0" aria-label={`Move ${name} down`} title="Move down" disabled={at === rooms.length - 1} onClick={() => move(at, 1)}><ArrowRightIcon className="rotate-90" /></GlassButton>
              <GlassButton size="md" className="w-10 !px-0" aria-label={`Remove ${name}`} title="Remove" onClick={() => remove(at)}><CloseIcon /></GlassButton>
            </div>
          </div>
        )
      })}
      {error && <p className="fld__error" role="alert">{error}</p>}
      {folders.length > 0 && <GlassButton className="room-picker__add" size="md" icon={<PlusIcon />} iconPosition="start" onClick={add}>Add room</GlassButton>}
    </div>
  )
}
