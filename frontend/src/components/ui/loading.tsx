import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** The kind of content that is on its way. */
export type LoadingShape =
  'page' | 'list' | 'lines' | 'cards' | 'stats' | 'detail' | 'form' | 'chat'

const PANEL = 'bg-card rounded-lg border shadow-sm'

function Bone({ className }: { className?: string }) {
  return <div className={cn('bg-foreground/8 rounded-md motion-safe:animate-pulse', className)} />
}

const times = (count: number, render: (index: number) => ReactNode) =>
  Array.from({ length: count }, (_, index) => render(index))

const Heading = () => (
  <div className="space-y-3">
    <Bone className="h-7 w-56 max-w-full" />
    <Bone className="h-4 w-80 max-w-full" />
  </div>
)

const Lines = () => (
  <div className="space-y-3">
    <Bone className="h-4 w-3/4" />
    <Bone className="h-4 w-full" />
    <Bone className="h-4 w-1/2" />
  </div>
)

const List = () => (
  <div className={cn(PANEL, 'divide-y')}>
    {times(5, (i) => (
      <div key={i} className="flex items-center gap-3 p-4">
        <Bone className="size-10 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <Bone className={i % 2 ? 'h-4 w-1/3' : 'h-4 w-1/2'} />
          <Bone className="h-3 w-1/4" />
        </div>
        <Bone className="h-6 w-16 shrink-0 rounded-full" />
      </div>
    ))}
  </div>
)

const Cards = () => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
    {times(8, (i) => (
      <div key={i} className={cn(PANEL, 'overflow-hidden')}>
        <Bone className="aspect-[4/3] rounded-none" />
        <div className="space-y-2 p-3">
          <Bone className="h-4 w-3/4" />
          <Bone className="h-4 w-1/3" />
          <Bone className="h-3 w-1/2" />
        </div>
      </div>
    ))}
  </div>
)

const Stats = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
      {times(4, (i) => (
        <div key={i} className={cn(PANEL, 'space-y-3 p-4')}>
          <Bone className="h-4 w-2/3" />
          <Bone className="h-8 w-1/3" />
          <Bone className="h-3 w-1/2" />
        </div>
      ))}
    </div>
    <List />
  </div>
)

const Detail = () => (
  <div className="max-w-3xl space-y-5">
    <Heading />
    <div className={cn(PANEL, 'grid gap-5 p-4 sm:grid-cols-2')}>
      {times(6, (i) => (
        <div key={i} className="space-y-2">
          <Bone className="h-3 w-1/3" />
          <Bone className="h-4 w-2/3" />
        </div>
      ))}
    </div>
    <Lines />
  </div>
)

const Form = () => (
  <div className="max-w-3xl space-y-5">
    <Heading />
    <div className={cn(PANEL, 'space-y-5 p-4')}>
      {times(4, (i) => (
        <div key={i} className="space-y-2">
          <Bone className="h-4 w-32" />
          <Bone className="h-10 w-full" />
        </div>
      ))}
      <Bone className="h-10 w-32" />
    </div>
  </div>
)

const Chat = () => (
  <div
    className={cn(PANEL, 'flex h-[calc(100dvh-15rem)] min-h-96 flex-col sm:h-[calc(100dvh-13rem)]')}
  >
    <div className="space-y-2 border-b p-4">
      <Bone className="h-5 w-40" />
      <Bone className="h-3 w-28" />
    </div>
    <div className="flex-1 space-y-4 overflow-hidden p-4">
      <Bone className="ml-auto h-16 w-3/5 rounded-2xl" />
      <Bone className="h-12 w-1/2 rounded-2xl" />
      <Bone className="ml-auto h-12 w-2/5 rounded-2xl" />
    </div>
    <div className="border-t p-3">
      <Bone className="h-11 w-full" />
    </div>
  </div>
)

const Page = () => (
  <div className="space-y-6">
    <Heading />
    <List />
  </div>
)

const SHAPES: Record<LoadingShape, () => ReactNode> = {
  page: Page,
  list: List,
  lines: Lines,
  cards: Cards,
  stats: Stats,
  detail: Detail,
  form: Form,
  chat: Chat,
}

/**
 * Grey shapes where the content will appear, so the page does not jump when it arrives. They fade
 * in after a moment: quick answers never flash them. Screen readers hear `label` instead.
 */
export function LoadingState({ label, shape = 'list' }: { label: string; shape?: LoadingShape }) {
  const Shape = SHAPES[shape]
  return (
    <div role="status" className="w-full">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="animate-appear">
        <Shape />
      </div>
    </div>
  )
}
