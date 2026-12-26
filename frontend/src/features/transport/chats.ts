import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { toQuery } from '@/features/farms/records'
import type { ChatMessage, MessageInput, ReactionInput } from '@/features/marketplace/api'
import { api, type Paginated } from '@/lib/api'

import { transportKeys, type TransportRequestDetail } from './api'

/** One chat per customer (requester) and transport company (provider). */
export type TransportChat = {
  id: number
  role: 'requester' | 'provider'
  counterpart: string
  provider: { id: number; business_name: string; accepting_requests: boolean; suspended: boolean }
  unread: boolean
  last_message_at: string
  created_at: string
}

export type TransportChatListItem = TransportChat & {
  /** The newest thing in the chat; steps of a request carry no text. */
  preview: { kind: 'message' | 'request'; from_me: boolean; text: string }
}

export type TransportChatDetail = TransportChat & {
  messages: ChatMessage[]
  /** The transport requests between these two, newest first. */
  requests: TransportRequestDetail[]
}

export function useTransportChats(
  filters: { role?: 'requester' | 'provider'; provider?: number },
  enabled = true,
) {
  const query = toQuery({ ...filters, page_size: 100 })
  return useQuery({
    queryKey: transportKeys.chats(query),
    queryFn: () => api.get<Paginated<TransportChatListItem>>(`/transport/chats/${query}`),
    enabled,
    refetchInterval: 15_000,
  })
}

/** An open chat; it looks for new messages every few seconds while the tab is visible. */
export function useTransportChat(id: number) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: transportKeys.chat(id),
    queryFn: async () => {
      const before = queryClient.getQueryData<TransportChatDetail>(transportKeys.chat(id))
      const data = await api.get<TransportChatDetail>(`/transport/chats/${id}/`)
      // Opening a chat marks it read on the server; refresh the counters if that changed.
      if (before?.last_message_at !== data.last_message_at) {
        void queryClient.invalidateQueries({ queryKey: transportKeys.notifications })
        void queryClient.invalidateQueries({ queryKey: transportKeys.allChats })
      }
      return data
    },
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 5_000,
  })
}

function useChatMutation<TInput>(fn: (input: TInput) => Promise<TransportChatDetail>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (chat) => {
      // A refresh that started earlier would put the old messages back.
      await queryClient.cancelQueries({ queryKey: transportKeys.chat(chat.id) })
      queryClient.setQueryData(transportKeys.chat(chat.id), chat)
      void queryClient.invalidateQueries({ queryKey: transportKeys.allChats })
    },
  })
}

export const useStartTransportChat = (providerId: number) =>
  useChatMutation((message: string) =>
    api.post<TransportChatDetail>(`/transport/providers/${providerId}/messages/`, { message }),
  )

export const useSendTransportMessage = (chatId: number) =>
  useChatMutation((input: MessageInput) =>
    api.post<TransportChatDetail>(`/transport/chats/${chatId}/messages/`, input),
  )

export const useTransportReact = (chatId: number) =>
  useChatMutation(({ id, emoji }: ReactionInput) =>
    api.post<TransportChatDetail>(`/transport/chats/${chatId}/messages/${id}/reaction/`, { emoji }),
  )
