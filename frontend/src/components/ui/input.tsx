import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export const fieldControlClass =
  'bg-card text-foreground w-full rounded-md border border-input px-3 text-base sm:text-sm shadow-xs transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(fieldControlClass, 'h-11 sm:h-10', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldControlClass, 'min-h-24 py-2', className)} {...props} />
}

/** Label around a small filter. Phones: label on top, two filters side by side. */
export const filterLabelClass =
  'flex min-w-0 text-sm max-sm:grow max-sm:basis-[45%] max-sm:flex-col max-sm:gap-1 sm:items-center sm:gap-2'

/** Height and phone width of the control in a filter; add the desktop width. */
export const filterControlClass = 'h-11 w-full sm:h-9'
