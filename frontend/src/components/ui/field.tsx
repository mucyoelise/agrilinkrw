import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react'

import { cn } from '@/lib/utils'

type FieldProps = {
  label: ReactNode
  error?: string
  hint?: ReactNode
  optional?: string
  className?: string
  children: ReactElement<Record<string, unknown>>
}

/**
 * After a form submit fails, move focus to its first invalid field so screen readers announce
 * the field and its error (WCAG 3.3.1, 4.1.3). Only when focus is already inside that form
 * or on one of its buttons (the user just submitted it), so an error never pulls focus from elsewhere on the page.
 */
function useFocusFirstError(id: string, error: string | undefined) {
  useEffect(() => {
    if (!error) return
    const control = document.getElementById(id)
    const form = control?.closest('form')
    const active = document.activeElement
    if (!control || !form || !active) return
    // A button can belong to a form without being inside it (its `form` attribute).
    const ownButton = active instanceof HTMLButtonElement && active.form === form
    if (!form.contains(active) && !ownButton) return
    if (form.querySelector('[aria-invalid="true"]') === control) control.focus()
  }, [id, error])
}

/** Label + control + hint + error, wired with the right ARIA attributes. */
export function Field({ label, error, hint, optional, className, children }: FieldProps) {
  const id = useId()
  useFocusFirstError(id, error)
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
      })
    : children

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {optional && <span className="text-muted-foreground font-normal"> ({optional})</span>}
      </label>
      {control}
      {hint && (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}
