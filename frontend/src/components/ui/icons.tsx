import type { ComponentProps } from 'react'

/** Small original line icons (24×24 grid, currentColor). Decorative: always aria-hidden. */
function Svg({ children, className, ...props }: ComponentProps<'svg'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ?? 'size-5 shrink-0'}
      {...props}
    >
      {children}
    </svg>
  )
}

export const OverviewIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />
  </Svg>
)

export const PlotIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M3 18c3-1.5 6-1.5 9 0s6 1.5 9 0M3 13.5c3-1.5 6-1.5 9 0s6 1.5 9 0M3 9c3-1.5 6-1.5 9 0s6 1.5 9 0" />
  </Svg>
)

export const CropIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M12 21V10M12 14c-3.5 0-6-2.5-6-6 3.5 0 6 2.5 6 6zM12 11c0-3.5 2.5-6 6-6 0 3.5-2.5 6-6 6z" />
  </Svg>
)

export const LivestockIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M5 9c0-2 1.5-3.5 3.5-3.5h7C17.5 5.5 19 7 19 9v4.5a4.5 4.5 0 0 1-4.5 4.5h-5A4.5 4.5 0 0 1 5 13.5zM5 8 3 6M19 8l2-2" />
    <path d="M9.5 15h.01M14.5 15h.01M10 11h.01M14 11h.01" />
  </Svg>
)

export const ActivityIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M8 3v4M16 3v4M4 10h16M8.5 14.5l2 2 4-4" />
  </Svg>
)

export const FinanceIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6.5 9.5h.01M17.5 14.5h.01" />
  </Svg>
)

export const SettingsIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Svg>
)

export const CheckIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
)

export const PlusIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)
