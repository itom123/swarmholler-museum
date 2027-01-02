import type { SectionId } from '@/library/section-spy'
import { ArchiveIcon, ExhibitionIcon, FrameIcon, SpaceIcon } from './museum-icons'
import { LocalIcon, PersonIcon } from './icons'
import type { SourceIcon, SourceTone } from './SourceOrb'

export const SECTION_LOOK: Record<SectionId, { label: string; name: string; icon: SourceIcon; tone: SourceTone }> = {
  'sec-works': { label: 'Works', name: 'Works', icon: FrameIcon, tone: 'copies' },
  'sec-exhibitions': { label: 'Exhibitions', name: 'Exhibitions and projects', icon: ExhibitionIcon, tone: 'notes' },
  'sec-artists': { label: 'Artists', name: 'Artists', icon: PersonIcon, tone: 'github' },
  'sec-spaces': { label: 'Spaces', name: 'Spaces', icon: SpaceIcon, tone: 'zlib' },
  'sec-archives': { label: 'Archives', name: 'Archives and their files', icon: ArchiveIcon, tone: 'index' },
  'sec-library': { label: 'Library', name: 'The Library of Babel', icon: LocalIcon, tone: 'local' },
}
