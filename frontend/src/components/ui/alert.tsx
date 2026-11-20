import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

const alertVariants = cva('rounded-md border px-4 py-3 text-sm', {
  variants: {
    variant: {
      info: 'bg-secondary/60 text-secondary-foreground border-secondary',
      success: 'bg-success/10 border-success/40',
      error: 'bg-destructive/10 border-destructive/40 text-foreground',
      warning: 'bg-warning/20 border-warning/50',
    },
  },
  defaultVariants: { variant: 'info' },
})

type AlertProps = ComponentProps<'div'> & VariantProps<typeof alertVariants>

export function Alert({ className, variant, ...props }: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}
