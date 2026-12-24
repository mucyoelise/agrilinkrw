import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { ListingUnit, Photo } from '@/features/marketplace/api'
import { PhotoBox, Price } from '@/features/marketplace/parts'
import { cn } from '@/lib/utils'

export type ChatProduct = {
  id: number
  title: string
  price_rwf: string
  unit: ListingUnit
  photo: Photo | null
  /** Unpublished products have no public page to open. */
  isPublic: boolean
}

/** The frame both a new and an existing chat share. */
export function ChatFrame({
  label,
  back,
  header,
  children,
}: {
  label: string
  back: string
  header: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section
      aria-label={label}
      className="bg-card flex h-[calc(100dvh-15rem)] min-h-96 flex-col overflow-hidden rounded-lg border shadow-sm sm:h-[calc(100dvh-13rem)]"
    >
      <header className="flex items-center gap-3 border-b p-3">
        <Link
          to={back}
          aria-label={t('messages.back')}
          className="hover:bg-accent flex size-10 shrink-0 items-center justify-center rounded-md text-xl lg:hidden"
        >
          ←
        </Link>
        {header}
      </header>
      {children}
    </section>
  )
}

/** The product a chat is about, quoted like a message being replied to. */
export function ProductQuote({ product, note }: { product: ChatProduct; note?: string | null }) {
  const { t } = useTranslation()
  const content = (
    <>
      <PhotoBox photo={product.photo ?? undefined} alt="" className="size-14 shrink-0 text-2xl" />
      <span className="min-w-0">
        <span className="text-muted-foreground block text-xs">{t('messages.aboutProduct')}</span>
        <span className="block font-semibold break-words">{product.title}</span>
        <span className="block text-sm">
          <Price price={product.price_rwf} unit={product.unit} />
        </span>
        {note && <span className="block text-sm">{note}</span>}
      </span>
    </>
  )
  const className =
    'border-l-primary bg-background flex items-center gap-3 rounded-md border border-l-4 p-2'
  return product.isPublic ? (
    <Link
      to={`/market/listings/${product.id}`}
      className={cn(className, 'hover:border-primary transition-colors')}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}

/** Text box with Send. Enter sends, Shift+Enter starts a new line. */
export function Composer({
  value,
  onChange,
  onSend,
  pending,
}: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  pending: boolean
}) {
  const { t } = useTranslation()
  function submit(event: FormEvent) {
    event.preventDefault()
    if (value.trim() && !pending) onSend()
  }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    submit(event)
  }
  return (
    <form onSubmit={submit} noValidate className="flex items-end gap-2">
      <Textarea
        aria-label={t('messages.write')}
        placeholder={t('messages.write')}
        rows={value.includes('\n') || value.length > 80 ? 3 : 1}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className="min-h-11 flex-1 resize-none py-2.5"
      />
      <SubmitButton
        pending={pending}
        pendingLabel={t('common.sending')}
        disabled={!value.trim() || pending}
        className="h-11"
      >
        {t('messages.send')}
      </SubmitButton>
    </form>
  )
}
