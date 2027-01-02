import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { toast } from '@/app/toast'
import { soundAt, type Entry } from '@/museum/catalogue'
import { clock } from '@/museum/words'
import { PauseIcon, PlayIcon } from './museum-icons'
import { SOFT } from './tones'

const SETTLED = 120
const STRIDE: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5 }

export function Sound({ entry }: { entry: Entry }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [isPlaying, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [aim, setAim] = useState<number | null>(null)
  const [length, setLength] = useState(0)

  useEffect(() => {
    if (aim === null) return
    const wait = setTimeout(() => {
      audio.current!.currentTime = aim
      setAt(aim)
      setAim(null)
    }, SETTLED)
    return () => clearTimeout(wait)
  }, [aim])

  const failed = () => toast.error('The sound did not play')
  const toggle = () => void (isPlaying ? audio.current!.pause() : audio.current!.play().catch((error: Error) => { if (error.name !== 'AbortError') failed() }))
  const shown = aim ?? at
  const stride = (event: KeyboardEvent) => {
    const by = STRIDE[event.key]
    if (!by || !length || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    event.stopPropagation()
    setAim(Math.min(length, Math.max(0, shown + by)))
  }
  return (
    <div className="sound" role="group" aria-label="Sound" onKeyDownCapture={stride}>
      <audio
        ref={audio} src={soundAt(entry)} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onDurationChange={(event) => setLength(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      />
      <GlassButton size="lg" material="tinted" className={`w-12 !px-0 ${SOFT}`} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause' : 'Play'} onClick={toggle}>
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </GlassButton>
      <RangeSlider label="Position in seconds" showValue={false} size="sm" min={0} max={Math.max(1, Math.floor(length))} step={1} value={Math.floor(shown)} onChange={(next) => { if (length) setAim(next) }} />
      <span className="sound__time">{clock(shown)} / {clock(length)}</span>
    </div>
  )
}
