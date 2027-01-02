import type { SVGProps } from 'react'

const base = (props: SVGProps<SVGSVGElement>) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  width: '1em',
  height: '1em',
  ...props,
})

export const FrameIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="4" y="4" width="16" height="16" rx="1.5" />
    <rect x="8" y="8" width="8" height="8" rx="0.5" />
  </svg>
)
export const ExhibitionIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3.5 19.5h17" />
    <rect x="3.5" y="5" width="7.5" height="9.5" rx="1" />
    <rect x="14.5" y="7" width="6" height="7.5" rx="1" />
  </svg>
)
export const SpaceIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 9.5 12 4l8 5.5M5 20h14M6.5 9.5V17M12 9.5V17M17.5 9.5V17M4 9.5h16" />
  </svg>
)
export const ArchiveIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3.5" y="4.5" width="17" height="5" rx="1" />
    <path d="M5 9.5v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9M10 13h4" />
  </svg>
)
export const EditIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m5 19 .8-3.7L16.2 4.9a1.9 1.9 0 0 1 2.7 0l.2.2a1.9 1.9 0 0 1 0 2.7L8.7 18.2 5 19Z" />
    <path d="m14.5 6.6 2.9 2.9" />
  </svg>
)
export const WholeRoomIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3.5 4 7.5v9l8 4 8-4v-9l-8-4Z" />
    <path d="M12 12v8.5M12 12 4 7.5M12 12l8-4.5" />
  </svg>
)
export const ExpandIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M14 4.5h5.5V10M10 19.5H4.5V14M19 5l-5.5 5.5M5 19l5.5-5.5" />
  </svg>
)
export const ShrinkIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M19 10h-5V5M5 14h5v5M14 10l5.5-5.5M10 14l-5.5 5.5" />
  </svg>
)
export const SoundIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 10v4M8 6.5v11M12 9v6M16 4.5v15M20 10v4" />
  </svg>
)
export const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" />
  </svg>
)
export const PauseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)} strokeWidth={3.5}>
    <path d="M8.5 6.5v11M15.5 6.5v11" />
  </svg>
)
