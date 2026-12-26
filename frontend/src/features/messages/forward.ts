import { useMutation, useQueryClient } from '@tanstack/react-query'

import { marketKeys } from '@/features/marketplace/api'
import { transportKeys } from '@/features/transport/api'
import { api } from '@/lib/api'

/** Where the forwarded message is now. The server copies its text from there. */
export type ForwardSource = { chat: 'product' | 'transport'; message: number }

/** An existing chat, or a listing or transport company to start one with. */
export type ForwardTarget = { kind: 'product' | 'transport' | 'listing' | 'provider'; id: number }

const PATHS: Record<ForwardTarget['kind'], (id: number) => string> = {
  product: (id) => `/marketplace/inquiries/${id}/messages/`,
  transport: (id) => `/transport/chats/${id}/messages/`,
  listing: (id) => `/marketplace/listings/${id}/inquiries/`,
  provider: (id) => `/transport/providers/${id}/messages/`,
}

/** Forwards one message and returns the page of the chat it went to. */
export function useForward(source: ForwardSource) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ kind, id }: ForwardTarget) => {
      const chat = await api.post<{ id: number }>(PATHS[kind](id), { forward: source })
      const isTransport = kind === 'transport' || kind === 'provider'
      return { isTransport, chatId: chat.id }
    },
    onSuccess: ({ isTransport, chatId }) => {
      const keys = isTransport
        ? [transportKeys.allChats, transportKeys.chat(chatId)]
        : [marketKeys.allInquiries, marketKeys.inquiry(chatId)]
      keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }))
    },
  })
}

export const chatPath = (isTransport: boolean, id: number) =>
  isTransport ? `/messages/transport/${id}` : `/messages/${id}`
