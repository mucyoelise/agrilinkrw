import { cn } from '@/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
    />
  )
}

export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" className="text-muted-foreground flex items-center gap-3 py-10">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}
