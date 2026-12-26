import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { useListings, useMyProfile, type ChatMessage } from '@/features/marketplace/api'
import { useMyProvider, useProviders } from '@/features/transport/api'
import { toFormErrors } from '@/lib/errors'

import { chatPath, useForward, type ForwardSource, type ForwardTarget } from './forward'
import { useRows } from './rows'

type Option = { target: ForwardTarget; name: string; detail: string }

const keyOf = ({ kind, id }: ForwardTarget) => `${kind}-${id}`

/** Sends a copy of a message to other chats, or starts a chat with it. */
export function ForwardDialog({
  message,
  chat,
  chatId,
  listSearch,
  onClose,
}: {
  message: ChatMessage
  /** The chat the message is in. */
  chat: ForwardSource['chat']
  chatId: number
  listSearch: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [search, setSearch] = useState('')
  const wanted = useSettled(search.trim())
  const { rows, companyOnly, isPending, isError, refetch } = useRows()
  const forward = useForward({ chat, message: message.id })
  const [sent, setSent] = useState<string[]>([])
  const [last, setLast] = useState<{ name: string; path: string } | null>(null)
  const errors = toFormErrors(forward.error, t)
  const problem = errors.form ?? Object.values(errors.fields)[0]

  useEffect(() => {
    const box = dialog.current
    if (box && !box.open) box.showModal()
  }, [])

  const words = search.trim().toLowerCase()
  const here = keyOf({ kind: chat, id: chatId })
  const chats: Option[] = rows
    .filter((row) => row.canWrite)
    .map((row) => ({
      target: { kind: row.group === 'transport' ? 'transport' : 'product', id: row.id } as const,
      name: row.counterpart,
      detail: row.subject,
    }))
    .filter((option) => keyOf(option.target) !== here)
    .filter((option) => `${option.name} ${option.detail}`.toLowerCase().includes(words))

  function send({ target, name }: Option) {
    setLast(null)
    forward.mutate(target, {
      onSuccess: ({ isTransport, chatId: id }) => {
        // A chat that was just started shows up in the list of chats under its own key.
        const started = keyOf({ kind: isTransport ? 'transport' : 'product', id })
        setSent((keys) => [...keys, keyOf(target), started])
        setLast({ name, path: chatPath(isTransport, id) + listSearch })
      },
    })
  }

  const list = (options: Option[]) => (
    <ul className="divide-y rounded-lg border">
      {options.map((option) => {
        const done = sent.includes(keyOf(option.target))
        return (
          <li key={keyOf(option.target)} className="flex items-center gap-3 p-2 pl-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{option.name}</span>
              <span className="text-muted-foreground block truncate text-sm">{option.detail}</span>
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={done || forward.isPending}
              aria-label={t(done ? 'messages.forward.sentTo' : 'messages.forward.sendTo', {
                name: option.name,
                detail: option.detail,
              })}
              onClick={() => send(option)}
            >
              {t(done ? 'messages.forward.sent' : 'messages.send')}
            </Button>
          </li>
        )
      })}
    </ul>
  )

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="bg-card text-foreground m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg rounded-lg border p-0 shadow-lg backdrop:bg-black/50"
    >
      <div className="flex max-h-[85dvh] flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-bold">
            {t('messages.forward.title')}
          </h2>
          <Button size="sm" variant="outline" onClick={() => dialog.current?.close()}>
            {t('messages.forward.done')}
          </Button>
        </div>
        <p className="border-l-primary bg-background line-clamp-3 shrink-0 rounded-md border border-l-4 px-3 py-2 text-sm break-words">
          {message.body}
        </p>
        <p className="text-muted-foreground text-xs">{t('messages.forward.privacy')}</p>
        <Input
          type="search"
          aria-label={t('messages.forward.search')}
          placeholder={t('messages.forward.search')}
          value={search}
          maxLength={100}
          onChange={(e) => setSearch(e.target.value)}
        />
        {problem && <Alert variant="error">{problem}</Alert>}
        <div role="status">
          {last && (
            <p className="text-sm">
              {t('messages.forward.success', { name: last.name })}{' '}
              <Link
                to={last.path}
                onClick={onClose}
                className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
              >
                {t('messages.transport.open')}
              </Link>
            </p>
          )}
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          <Group title={t('messages.list')}>
            {isPending ? (
              <LoadingState label={t('common.loading')} />
            ) : isError ? (
              <LoadError onRetry={refetch} />
            ) : chats.length > 0 ? (
              list(chats)
            ) : (
              <p className="text-muted-foreground text-sm">{t('messages.forward.noChats')}</p>
            )}
          </Group>
          {!companyOnly &&
            (wanted.length >= 2 ? (
              <NewContacts search={wanted} list={list} />
            ) : (
              <p className="text-muted-foreground text-sm">{t('messages.forward.searchHint')}</p>
            ))}
        </div>
      </div>
    </dialog>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

/** Sellers (through a product) and transport companies the user has no chat with yet. */
function NewContacts({ search, list }: { search: string; list: (options: Option[]) => ReactNode }) {
  const { t } = useTranslation()
  const { rows } = useRows()
  const listings = useListings({ q: search })
  const providers = useProviders({ q: search })
  const myShop = useMyProfile().data?.id
  const myCompany = useMyProvider().data?.id

  if (listings.isPending || providers.isPending) return <LoadingState label={t('common.loading')} />
  if (listings.isError || providers.isError) {
    return (
      <LoadError
        onRetry={() => {
          void listings.refetch()
          void providers.refetch()
        }}
      />
    )
  }

  const running = new Set(
    rows.filter((r) => r.group === 'buying' && r.canWrite).map((r) => r.subjectId),
  )
  const companies = new Set(rows.filter((r) => r.group === 'transport').map((r) => r.subjectId))
  const options: Option[] = [
    ...listings.data.results
      .filter((l) => l.seller.id !== myShop && !running.has(l.id))
      .map((l) => ({
        target: { kind: 'listing', id: l.id } as const,
        name: l.seller.shop_name,
        detail: l.title,
      })),
    ...providers.data.results
      .filter((p) => p.id !== myCompany && !companies.has(p.id))
      .map((p) => ({
        target: { kind: 'provider', id: p.id } as const,
        name: p.business_name,
        detail: t('messages.transport.company'),
      })),
  ]
  return (
    <Group title={t('messages.forward.newContacts')}>
      {options.length > 0 ? (
        list(options)
      ) : (
        <p className="text-muted-foreground text-sm">{t('messages.forward.noContacts')}</p>
      )}
    </Group>
  )
}

/** The value once typing has paused, so not every letter is a search. */
function useSettled(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 300)
    return () => window.clearTimeout(timer)
  }, [value])
  return settled
}
