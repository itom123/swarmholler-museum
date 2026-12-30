import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupText } from '@/components/liquid-glass'
import { T } from '@/library/copy'
import { ArrowLeftIcon, ArrowRightIcon } from './icons'
import { SOFT } from './tones'

type Props = { label: string; ariaLabel: string; canPrev: boolean; canNext: boolean; busy: boolean; onPrev: () => void; onNext: () => void; className?: string }

export function Pager({ label, ariaLabel, canPrev, canNext, busy, onPrev, onNext, className = SOFT }: Props) {
  return (
    <GlassButtonGroup aria-label={ariaLabel} size="md" material="tinted" className={className}>
      <GlassButtonGroupItem disabled={!canPrev || busy} onClick={onPrev} aria-label={T.prev}><ArrowLeftIcon /></GlassButtonGroupItem>
      <GlassButtonGroupText>{label}</GlassButtonGroupText>
      <GlassButtonGroupItem disabled={!canNext || busy} onClick={onNext} aria-label={T.next}><ArrowRightIcon /></GlassButtonGroupItem>
    </GlassButtonGroup>
  )
}
