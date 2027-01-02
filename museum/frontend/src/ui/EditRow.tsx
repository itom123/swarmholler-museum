import { useId, useRef, type ReactNode } from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { GlassField } from './GlassField'
import { GlassText } from './GlassText'
import { CloseIcon } from './icons'
import { MoreMenu, type MenuEntry } from './MoreMenu'

const FOCUS_MS = 60

export const EditRow = ({ children, cells = 1 }: { children: ReactNode; cells?: number }) => <div className="edit-row" data-cells={cells}>{children}</div>

type FieldProps = { label: string; name: string; value: string; onChange: (value: string) => void; error?: string | null; placeholder?: string }

export function EditField({ label, name, value, onChange, error, placeholder, decimal }: FieldProps & { decimal?: boolean }) {
  return (
    <Field className="edit-cell" invalid={!!error} name={name}>
      <FieldLabel className="edit-cell__label">{label}</FieldLabel>
      <GlassField
        size="md" name={name} value={value} onValueChange={onChange} placeholder={placeholder} inputMode={decimal ? 'decimal' : undefined}
        autoComplete="off" clearable={false} className="w-full" aria-invalid={!!error || undefined}
      />
      {error && <p className="fld__error" role="alert">{error}</p>}
    </Field>
  )
}

export function EditLong({ label, name, value, onChange, error, placeholder, required }: FieldProps & { required?: boolean }) {
  const id = useId()
  return (
    <div className="edit-cell">
      <label className="edit-cell__label edit-cell__label--top" htmlFor={id}>{label}{required && <span className="fld__req" aria-hidden> *</span>}</label>
      <GlassText id={id} name={name} value={value} onChange={onChange} placeholder={placeholder} required={required} invalid={!!error} />
      {error && <p className="fld__error" role="alert">{error}</p>}
    </div>
  )
}

export function EditChoice({ label, value, choices, onChange }: { label: string; value: string; choices: readonly string[]; onChange: (value: string) => void }) {
  return (
    <GlassSelect
      label={label} value={value || 'none'} className="edit-choice" onValueChange={(next) => onChange(!next || next === 'none' ? '' : next)}
      options={[{ value: 'none', label: 'None' }, ...choices.map((choice) => ({ value: choice, label: choice }))]}
    />
  )
}

export function EditGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="edit-cell" role="group" aria-label={label}>
      <span className="edit-cell__label edit-cell__label--top" aria-hidden>{label}</span>
      <div className="edit-cell__group">{children}</div>
    </div>
  )
}

export function GrowText({ label, name, value, onChange, placeholder, className = '' }: { label: string; name: string; value: string; onChange: (value: string) => void; placeholder?: string; className?: string }) {
  return <textarea className={`ta grow ${className}`} rows={1} name={name} aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
}

export function ItemMenu({ name, moves, onRemove }: { name: string; moves: readonly (MenuEntry | false)[]; onRemove: () => void }) {
  const place = useRef<HTMLSpanElement>(null)
  const remove = () => {
    const item = place.current!.closest('li')!
    const items = item.parentElement!
    const at = [...items.children].indexOf(item)
    onRemove()
    setTimeout(() => {
      const next = items.isConnected && (items.children[at] ?? items.children[at - 1])
      const field = next ? next.querySelector<HTMLElement>('.item__menu button') : document.querySelector<HTMLElement>('#edit-part .find input, #edit-part button')
      if (!document.activeElement || document.activeElement === document.body) field?.focus({ preventScroll: true })
    }, FOCUS_MS)
  }
  return (
    <span ref={place} className="item__menu">
      {moves.some(Boolean)
        ? <MoreMenu label={`More for ${name}`} entries={[...moves, '-', { label: 'Remove', destructive: true, onSelect: remove }]} />
        : <GlassButton size="md" className="w-10 !px-0" aria-label={`Remove ${name}`} title="Remove" onClick={remove}><CloseIcon /></GlassButton>}
    </span>
  )
}
