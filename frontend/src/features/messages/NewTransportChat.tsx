import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { useMyProvider, useProvider, type PublicProvider } from '@/features/transport/api'
import { useStartTransportChat, useTransportChats } from '@/features/transport/chats'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { ChatFrame, Composer, Starters } from './ChatParts'

/** Opened by "Contact company": reopens the chat with this company, or prepares the first one. */
export function NewTransportChat({ providerId }: { providerId: number }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const chats = useTransportChats({ role: 'requester', provider: providerId })
  const provider = useProvider(providerId)
  const mine = useMyProvider(Boolean(user))

  if (chats.isPending || provider.isPending)
    return <LoadingState shape="chat" label={t('common.loading')} />
  if (chats.isError) return <LoadError onRetry={() => void chats.refetch()} />
  const existing = chats.data.results[0]
  if (existing) return <Navigate to={`/messages/transport/${existing.id}`} replace />
  if (provider.isError) {
    return isApiError(provider.error, 404) ? (
      <Alert variant="error">{t('transport.providerNotFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void provider.refetch()} />
    )
  }
  if (mine.data?.id === providerId) {
    return <Alert variant="info">{t('messages.transport.own')}</Alert>
  }
  if (!user?.email_verified) {
    return <Alert variant="info">{t('transport.request.confirmEmail')}</Alert>
  }
  return <Draft provider={provider.data} />
}

function Draft({ provider }: { provider: PublicProvider }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const start = useStartTransportChat(provider.id)
  const [message, setMessage] = useState('')
  const errors = toFormErrors(start.error, t)
  const problem = errors.form ?? errors.fields.message

  return (
    <ChatFrame
      label={t('messages.chatWith', { name: provider.business_name })}
      back={`/transport/providers/${provider.id}`}
      header={
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">{provider.business_name}</h2>
          <p className="text-muted-foreground truncate text-sm">
            {provider.vehicle_types.map((v) => t(`vehicleTypes.${v}`)).join(', ')} ·{' '}
            {t('transport.basedIn', { district: provider.base_district.name })}
          </p>
        </div>
      }
    >
      <Starters
        hint={t('messages.transport.newHint')}
        options={(['price', 'available', 'livestock'] as const).map((key) =>
          t(`messages.transport.starters.${key}`),
        )}
        onPick={setMessage}
      />
      <div className="space-y-3 border-t p-3">
        {problem && <Alert variant="error">{problem}</Alert>}
        <Composer
          value={message}
          onChange={setMessage}
          pending={start.isPending}
          onSend={() =>
            start.mutate(message.trim(), {
              onSuccess: (chat) => navigate(`/messages/transport/${chat.id}`, { replace: true }),
            })
          }
        />
        <p className="text-muted-foreground text-xs">{t('messages.transport.privacy')}</p>
      </div>
    </ChatFrame>
  )
}
