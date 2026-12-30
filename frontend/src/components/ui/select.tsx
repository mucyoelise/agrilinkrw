import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

import { CheckIcon, ChevronDownIcon } from './icons'
import { fieldControlClass } from './input'

/**
 * A dropdown, written like a native <select> with <option> and <optgroup> children, that opens our
 * own list: the browser's looks different everywhere and can't be styled. Give it a width where
 * its container has none. Without matchMedia (tests, unless they stub it) it stays native.
 */
export function Select(props: ComponentProps<'select'>) {
  if (typeof window.matchMedia === 'function') return <ListSelect {...props} />
  const { className, ...rest } = props
  return <select className={cn(fieldControlClass, 'h-11 sm:h-10', className)} {...rest} />
}

type Choice = { index: number; text: string; disabled: boolean }
type Group = { label: string | null; choices: Choice[] }

function readGroups(select: HTMLSelectElement): Group[] {
  const groups: Group[] = []
  for (const option of select.options) {
    const parent = option.parentElement
    const label = parent instanceof HTMLOptGroupElement ? parent.label : null
    let group = groups.at(-1)
    if (!group || group.label !== label) groups.push((group = { label, choices: [] }))
    group.choices.push({
      index: option.index,
      text: option.text,
      disabled: option.disabled || (parent instanceof HTMLOptGroupElement && parent.disabled),
    })
  }
  return groups
}

/**
 * The real <select> stays in the page, hidden: it holds the options and value, and choosing sends
 * its normal change event, so callers can't tell the difference.
 */
function ListSelect({
  id,
  className,
  disabled,
  'aria-label': ariaLabel,
  'aria-invalid': invalid,
  'aria-describedby': describedBy,
  required,
  children,
  ...rest
}: ComponentProps<'select'>) {
  const select = useRef<HTMLSelectElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState<{ groups: Group[]; selected: number; label: string } | null>(
    null,
  )

  // The options and the value both come from the caller.
  useLayoutEffect(() => {
    setText(select.current?.selectedOptions[0]?.text ?? '')
  }, [children, rest.value])

  function show() {
    if (!select.current) return
    // Safari doesn't focus a tapped button; closing the list returns to what had the focus.
    button.current?.focus()
    setOpen({
      groups: readGroups(select.current),
      selected: select.current.selectedIndex,
      label: ariaLabel ?? button.current?.labels?.[0]?.firstChild?.textContent ?? '',
    })
  }

  function pick(index: number) {
    const control = select.current
    setOpen(null)
    button.current?.focus()
    if (!control || control.selectedIndex === index) return
    control.selectedIndex = index
    control.dispatchEvent(new Event('change', { bubbles: true }))
  }

  return (
    // The button is taken out of the layout so that a long choice can't widen the page.
    <span className={cn('relative block h-11 w-full max-sm:min-h-11 sm:h-10', className)}>
      {/* First, so that a label around the dropdown belongs to the button. */}
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open !== null}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={show}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          show()
        }}
        className={cn(
          fieldControlClass,
          'enabled:hover:border-ring absolute inset-0 flex items-center gap-2 text-left -outline-offset-1',
          open && 'border-ring',
        )}
      >
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <ChevronDownIcon
          className={cn(
            'text-muted-foreground size-5 shrink-0 transition-transform lg:size-4',
            open && 'rotate-180',
          )}
        />
      </button>
      <select ref={select} hidden aria-hidden="true" tabIndex={-1} disabled={disabled} {...rest}>
        {children}
      </select>
      {open &&
        createPortal(
          <OptionList
            id={listId}
            label={open.label}
            anchor={button}
            groups={open.groups}
            selected={open.selected}
            onPick={pick}
            onClose={() => setOpen(null)}
          />,
          document.body,
        )}
    </span>
  )
}

const MARGIN = 8

/** Below the button if there is reasonable room (the list scrolls), otherwise the roomier side. */
function place(box: HTMLDialogElement, anchor: HTMLElement) {
  const at = anchor.getBoundingClientRect()
  const width = Math.min(Math.max(at.width, 224), window.innerWidth - 2 * MARGIN)
  const below = window.innerHeight - at.bottom - MARGIN
  const above = at.top - MARGIN
  box.style.width = `${width}px`
  box.style.maxHeight = 'none'
  const wanted = Math.min(box.offsetHeight, 360)
  const down = below >= Math.min(wanted, 240) || below >= above
  box.style.left = `${Math.max(MARGIN, Math.min(at.left, window.innerWidth - width - MARGIN))}px`
  box.style.maxHeight = `${Math.min(360, (down ? below : above) - 4)}px`
  box.style.top = down ? `${at.bottom + 4}px` : 'auto'
  box.style.bottom = down ? 'auto' : `${window.innerHeight - at.top + 4}px`
}

/** A modal <dialog>: nothing can cut it off, and Escape or a tap outside closes it. */
function OptionList({
  id,
  label,
  anchor,
  groups,
  selected,
  onPick,
  onClose,
}: {
  id: string
  label: string
  anchor: { current: HTMLElement | null }
  groups: Group[]
  selected: number
  onPick: (index: number) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const typed = useRef({ text: '', at: 0 })

  useLayoutEffect(() => {
    const box = dialog.current
    const button = anchor.current
    if (!box || !button) return
    if (!box.open) box.showModal()
    const update = () => place(box, button)
    update()
    const options = box.querySelectorAll<HTMLElement>('[role=option]:not([aria-disabled])')
    const start =
      box.querySelector<HTMLElement>('[aria-selected=true]:not([aria-disabled])') ?? options[0]
    start?.focus()
    // Turning the phone or closing its keyboard moves the button.
    window.addEventListener('resize', update)
    // On computers the page can scroll behind the list (index.css); the list would stay behind.
    const onScroll = (event: Event) => {
      if (event.target === document) box.close()
    }
    document.addEventListener('scroll', onScroll)
    return () => {
      window.removeEventListener('resize', update)
      document.removeEventListener('scroll', onScroll)
    }
  }, [anchor])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const options = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[role=option]:not([aria-disabled])'),
    ]
    const now = options.indexOf(document.activeElement as HTMLElement)
    let next: HTMLElement | undefined
    if (event.key === 'ArrowDown') next = options[Math.min(now + 1, options.length - 1)]
    else if (event.key === 'ArrowUp') next = options[Math.max(now - 1, 0)]
    else if (event.key === 'Home') next = options[0]
    else if (event.key === 'End') next = options.at(-1)
    else if (event.key === 'Tab') {
      event.preventDefault()
      dialog.current?.close()
      return
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      options[now]?.click()
      return
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Typing jumps to the option that starts with those letters.
      const text = event.timeStamp - typed.current.at < 700 ? typed.current.text : ''
      typed.current = { text: text + event.key.toLowerCase(), at: event.timeStamp }
      next = options.find((o) => o.textContent.toLowerCase().startsWith(typed.current.text))
    } else return
    event.preventDefault()
    next?.focus()
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      className="select-list bg-popover text-popover-foreground motion-safe:animate-list fixed inset-auto m-0 max-w-none overflow-y-auto overscroll-contain rounded-lg border p-0 shadow-lg backdrop:bg-black/20 lg:backdrop:bg-transparent"
    >
      <div id={id} role="listbox" aria-label={label} onKeyDown={onKeyDown} className="p-1">
        {groups.map((group, i) => {
          const rows = group.choices.map((choice) => (
            <div
              key={choice.index}
              role="option"
              tabIndex={-1}
              aria-selected={choice.index === selected}
              aria-disabled={choice.disabled || undefined}
              onClick={
                choice.disabled
                  ? undefined
                  : () => {
                      // Before the choice is handled: behind an open dialog nothing can get the focus.
                      dialog.current?.close()
                      onPick(choice.index)
                    }
              }
              // One highlight for mouse and keyboard.
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse' && !choice.disabled)
                  event.currentTarget.focus({ preventScroll: true })
              }}
              className={cn(
                'focus:bg-accent flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm outline-hidden focus:shadow-[inset_3px_0_0_var(--primary)] lg:min-h-9 lg:py-1.5',
                choice.disabled ? 'opacity-50' : 'cursor-pointer',
                choice.index === selected && 'text-primary font-bold',
              )}
            >
              <span className="min-w-0 flex-1 break-words">{choice.text}</span>
              {choice.index === selected && <CheckIcon className="size-4 shrink-0" />}
            </div>
          ))
          return group.label === null ? (
            rows
          ) : (
            <div key={`group-${i}`} role="group" aria-label={group.label}>
              <div
                aria-hidden="true"
                className="text-muted-foreground px-3 pt-3 pb-1 text-xs font-bold"
              >
                {group.label}
              </div>
              {rows}
            </div>
          )
        })}
      </div>
    </dialog>
  )
}
