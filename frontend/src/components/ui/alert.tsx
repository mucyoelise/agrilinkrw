import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

const alertVariants = cva('rounded-md border px-4 py-3 text-sm', {
  variants: {
    variant: {
      info: 'bg-secondary text-secondary-foreground border-success/20',
      success: 'bg-success-soft border-success/30',
      error: 'bg-destructive-soft border-destructive/30 text-foreground',
      warning: 'bg-warning-soft border-warning/50',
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
