import { GlassLayer, type GlassOptics } from '@/components/liquid-glass/glass-layer'

const FIELD: GlassOptics = {
  outlineColor: '#000000', outlineAlpha: 0.13, outlineWidth: 0.85, inner: 0.25, reflection: 0.25, caustic: 0.25, rim: 0.75, mirror: 0.25, saturation: 2,
  shadow: 1, shadowSoftness: 1, shadowOffset: 1, shadowFlush: false,
}

type Props = { id: string; name: string; value: string; onChange: (value: string) => void; placeholder?: string; required?: boolean; invalid?: boolean }

export function GlassText({ id, name, value, onChange, placeholder, required, invalid }: Props) {
  return (
    <div className="glass-text" data-glass-host="">
      <GlassLayer material="clear" surface="liquid" tint={0.74} blur={3.5} swell={false} optics={FIELD} />
      <textarea
        id={id} rows={1} name={name} value={value} placeholder={placeholder} required={required} aria-invalid={invalid || undefined}
        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }}
        onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
      />
    </div>
  )
}
