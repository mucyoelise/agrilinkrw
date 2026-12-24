/**
 * Accessibility regression guards for issues found in the 2026-11-23 browser audit
 * (docs/production-readiness.md §3). jsdom has no layout or colour rendering, so these check
 * the sources directly: the colour tokens in index.css and the link styles in components.
 */
import { describe, expect, it } from 'vitest'

// Read as text through Vite (no Node APIs in the app's TypeScript config).
import indexCss from '../index.css?raw'

const SOURCES = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

// --- WCAG 1.4.3 contrast of the light theme's colour tokens -------------------------------
type Oklch = [number, number, number]

function lightTokens(): Record<string, Oklch> {
  const css = indexCss
  const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')))
  const tokens: Record<string, Oklch> = {}
  for (const m of root.matchAll(/--([\w-]+):\s*oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/g)) {
    tokens[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])]
  }
  return tokens
}

/** Relative luminance of an OKLCH colour (OKLab → linear sRGB, clamped to the gamut). */
function luminance([L, C, h]: Oklch): number {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl
}

function contrast(fg: Oklch, bg: Oklch): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('colour tokens (WCAG 1.4.3, 4.5:1 for normal text)', () => {
  const t = lightTokens()
  const pairs: [string, string][] = [
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    ['muted-foreground', 'muted'],
    ['muted-foreground', 'card'],
    ['muted-foreground', 'background'],
    ['accent-foreground', 'accent'],
    ['destructive-foreground', 'destructive'],
    // Badges and the stock history: white on green, green text on white (4.33:1 before the fix).
    ['success-foreground', 'success'],
    ['success', 'card'],
    ['warning-foreground', 'warning'],
    // Links and link-style buttons on every surface.
    ['primary', 'card'],
    ['primary', 'background'],
    ['primary', 'muted'],
    ['primary', 'accent'],
    ['destructive', 'card'],
    // Soft status pills.
    ['success', 'success-soft'],
    ['warning-soft-foreground', 'warning-soft'],
    ['destructive-soft-foreground', 'destructive-soft'],
    // Dark green navigation and banners.
    ['sidebar-foreground', 'sidebar'],
    ['sidebar-muted', 'sidebar'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
    ['banner-foreground', 'banner-from'],
    ['banner-foreground', 'banner-to'],
  ]

  it.each(pairs)('%s on %s', (fg, bg) => {
    expect(t[fg], fg).toBeDefined()
    expect(t[bg], bg).toBeDefined()
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5)
  })
})

// --- WCAG 1.4.1: links must not be identified by colour alone ------------------------------
describe('link styles (WCAG 1.4.1)', () => {
  it('never underlines links only on hover', () => {
    const files = Object.keys(SOURCES)
    expect(files.length).toBeGreaterThan(50)
    // A hover-only underline means the link is coloured text until hovered: colour alone.
    const offenders = files.filter((file) =>
      /(^|[\s'"`])hover:underline([\s'"`]|$)/m.test(SOURCES[file]),
    )
    expect(offenders).toEqual([])
  })
})
