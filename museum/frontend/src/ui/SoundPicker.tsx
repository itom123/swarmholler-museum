import { useRef } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { CloseIcon } from './icons'
import { SoundIcon } from './museum-icons'
import { SOFT } from './tones'

export type SoundDraft = { name: string; file?: File }

const ACCEPTED = '.mp3,.flac'

export function SoundPicker({ sound, onChange }: { sound: SoundDraft | null; onChange: (sound: SoundDraft | null) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="sound-picker">
      {sound ? (
        <>
          <SoundIcon className="sound-picker__icon" />
          <span className="sound-picker__name" title={sound.name}>{sound.name}</span>
          <GlassButton size="md" className="w-10 !px-0" aria-label={`Remove ${sound.name}`} title="Remove" onClick={() => onChange(null)}><CloseIcon /></GlassButton>
        </>
      ) : <GlassButton size="md" material="tinted" className={SOFT} icon={<SoundIcon />} iconPosition="start" onClick={() => input.current?.click()}>Choose a sound</GlassButton>}
      <input ref={input} type="file" accept={ACCEPTED} hidden onChange={(event) => {
        const file = event.target.files?.[0]
        if (file) onChange({ name: file.name, file })
        event.target.value = ''
      }} />
    </div>
  )
}
