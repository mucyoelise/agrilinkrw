/**
 * Original decorative illustration: terraced hills under a morning sun, drawn in
 * translucent white for the dark green banner. Purely decorative (aria-hidden).
 */
export function HillsArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 120"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="330" cy="38" r="18" className="fill-warning/80" />
      <path d="M0 86 C60 52 120 50 180 74 S300 104 400 66 V120 H0 Z" className="fill-white/8" />
      <path d="M0 100 C80 72 150 78 220 96 S340 112 400 92 V120 H0 Z" className="fill-white/8" />
      <g className="stroke-white/15" fill="none" strokeWidth="2" strokeLinecap="round">
        <path d="M30 84 C70 66 110 64 150 74" />
        <path d="M20 94 C66 76 116 74 170 86" />
        <path d="M230 98 C280 104 320 98 380 84" />
        <path d="M250 108 C300 112 340 106 392 96" />
      </g>
      <path
        d="M0 112 C90 98 180 104 260 112 S360 118 400 110 V120 H0 Z"
        className="fill-white/10"
      />
    </svg>
  )
}
