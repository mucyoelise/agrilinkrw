import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CloseIcon } from '@/components/ui/icons'

/**
 * The menu on phones and tablets, sliding in from the left. A modal <dialog>, so the browser
 * keeps focus inside, closes it with Escape and returns focus to the menu button.
 */
export function MobileMenu({
  brand,
  children,
  footer,
  onClose,
}: {
  brand: ReactNode
  children: ReactNode
  /** Stays visible below the scrolling links. */
  footer: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const box = dialog.current
    if (!box || box.open) return
    box.showModal()
    // The browser focuses the first link, and Safari then draws a ring around the logo even after
    // a tap. The panel takes the focus instead; Tab still goes to the first link.
    box.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={t('nav.menu')}
      onClose={onClose}
      // The panel fills the dialog, so a click on the dialog itself is one on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      className="mobile-menu bg-sidebar text-sidebar-foreground motion-safe:animate-menu fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-[min(20rem,85vw)] max-w-none p-0 shadow-lg outline-none backdrop:bg-black/50 print:hidden [&_:focus-visible]:outline-white"
    >
      <div className="flex h-full flex-col">
        <div className="border-sidebar-border flex min-h-14 shrink-0 items-center justify-between gap-3 border-b py-2 pr-2 pl-4">
          {brand}
          <button
            type="button"
            aria-label={t('nav.closeMenu')}
            onClick={() => dialog.current?.close()}
            className="hover:bg-sidebar-accent flex size-11 shrink-0 items-center justify-center rounded-md text-white"
          >
            <CloseIcon className="size-6" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
          {children}
        </div>
        <div className="border-sidebar-border shrink-0 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      </div>
    </dialog>
  )
}
