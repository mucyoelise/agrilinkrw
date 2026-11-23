import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

import { pageTitle } from '@/lib/pageTitle'

/**
 * Single-page-app navigation support (accessibility audit 2026-11-23):
 * - keeps `document.title` in sync with the page's `<h1>`, including headings that appear
 *   after data loads;
 * - after a navigation (path change, not the first load or a search-parameter change), moves
 *   focus to the new page's `<h1>` so screen readers announce it and keyboard users continue
 *   from the top of the content instead of from `<body>`.
 */
export function RouteFocus({ mainId = 'main' }: { mainId?: string }) {
  const { pathname } = useLocation()
  // The path focus was last handled for. Comparing paths (not a "first run" flag) keeps this
  // correct when React StrictMode runs effects twice in development.
  const handledPath = useRef(pathname)
  const pendingFocus = useRef(false)

  useEffect(() => {
    if (handledPath.current === pathname) return
    handledPath.current = pathname
    pendingFocus.current = true
    // If the user focuses something themselves first (e.g. starts typing in a form while the
    // heading is still loading), never take focus away from them.
    const cancel = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null
      if (target && target.tagName !== 'H1' && target.id !== mainId) pendingFocus.current = false
    }
    document.addEventListener('focusin', cancel)
    // If no heading appears (e.g. an error page without one), focus the main region instead.
    const fallback = window.setTimeout(() => {
      if (!pendingFocus.current) return
      pendingFocus.current = false
      document.getElementById(mainId)?.focus()
    }, 3000)
    return () => {
      window.clearTimeout(fallback)
      document.removeEventListener('focusin', cancel)
    }
  }, [pathname, mainId])

  useEffect(() => {
    const main = document.getElementById(mainId)
    if (!main) return
    const sync = () => {
      const heading = main.querySelector('h1')
      const title = pageTitle(heading?.textContent)
      if (document.title !== title) document.title = title
      if (heading && pendingFocus.current) {
        pendingFocus.current = false
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
        heading.focus()
      }
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(main, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [mainId])

  return null
}
