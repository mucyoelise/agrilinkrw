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

export const MarketIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5" />
  </Svg>
)

export const InquiryIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 9h8M8 12h5" />
  </Svg>
)

export const OrderIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="m4 8 8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />
  </Svg>
)

export const TransportIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M7 17H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h10v11h-3M14 10h4l3 3v3a1 1 0 0 1-1 1h-1" />
    <circle cx="9" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
  </Svg>
)

export const CommunityIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17 14.4c2 .7 3.5 2.4 3.5 4.6" />
  </Svg>
)

/** Three linked people-dots around a shared centre. */
export const CooperativeIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <circle cx="12" cy="5.5" r="2.5" />
    <circle cx="5.5" cy="17" r="2.5" />
    <circle cx="18.5" cy="17" r="2.5" />
    <path d="M10.7 7.8 6.8 14.8M13.3 7.8l3.9 7M8 17h8" />
  </Svg>
)

export const AccountIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" />
  </Svg>
)

export const MonitorIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />
  </Svg>
)

export const SettingsIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Svg>
)

export const AlertIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M12 4 2.5 20h19zM12 10v4.5M12 17.2h.01" />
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

export const BellIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" />
  </Svg>
)

export const HelpIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.7M12 16.4h.01" />
  </Svg>
)

export const MenuIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
)

export const CloseIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
)
export const ChevronDownIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
)
export const SignOutIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M10 4H5v16h5M9 12h11m-4-4 4 4-4 4" />
  </Svg>
)
export const ArrowLeftIcon = (p: ComponentProps<'svg'>) => (
  <Svg {...p}>
    <path d="M19 12H5m6-6-6 6 6 6" />
  </Svg>
)
