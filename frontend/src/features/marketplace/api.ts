import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'

import { toQuery } from '@/features/farms/records'
import { serverName } from '@/i18n/serverNames'
import { api, apiFetch, type Paginated } from '@/lib/api'
import { intlLocale } from '@/lib/format'

export const PRODUCE_CATEGORIES = ['crop_produce', 'livestock', 'animal_product'] as const
export const INPUT_CATEGORIES = [
  'seeds',
  'fertilizer',
  'pesticide',
  'feed',
  'veterinary',
  'equipment',
  'other_input',
] as const
export type ListingCategory =
  (typeof PRODUCE_CATEGORIES)[number] | (typeof INPUT_CATEGORIES)[number]

export const LISTING_UNITS = [
  'kg',
  'tonne',
  'bag',
  'crate',
  'bunch',
  'piece',
  'litre',
  'egg',
  'tray',
  'head',
  'packet',
  'bottle',
] as const
export type ListingUnit = (typeof LISTING_UNITS)[number]

export type SellerType = 'producer' | 'supplier' | 'both'
export const SELLER_TYPES: SellerType[] = ['producer', 'supplier', 'both']
export type ListingStatus = 'draft' | 'published' | 'closed'

/** Categories each shop type may list (matches the API rule). */
export function categoriesFor(type: SellerType): ListingCategory[] {
  if (type === 'producer') return [...PRODUCE_CATEGORIES]
  if (type === 'supplier') return [...INPUT_CATEGORIES]
  return [...PRODUCE_CATEGORIES, ...INPUT_CATEGORIES]
}

type AreaRef = { id: number; name: string }
export type Place = { district: AreaRef; province: AreaRef }
export type Photo = { id: number; url: string; width: number; height: number }

export type PublicListing = {
  id: number
  title: string
  description: string
  category: ListingCategory
  quantity: string
  unit: ListingUnit
  price_rwf: string
  location: Place
  photos: Photo[]
  published_at: string
  seller: { id: number; shop_name: string; reviewed: boolean }
}

export type PublicSeller = {
  id: number
  shop_name: string
  seller_type: SellerType
  description: string
  reviewed: boolean
  location: Place
  member_since: string
  listing_count: number
}

export type MyProfile = {
  id: number
  shop_name: string
  seller_type: SellerType
  description: string
  district: number
  location: Place
  review_status: 'not_reviewed' | 'reviewed'
  suspended: boolean
  created_at: string
}

export type SourceRef = {
  kind: 'planting_cycle' | 'batch' | 'animal'
  id: number
  farm_id: number
  label: string
}

export type MyListing = Omit<PublicListing, 'seller'> & {
  district: number
  status: ListingStatus
  published_at: string | null
  source: SourceRef | null
  inquiry_count: number
  created_at: string
  updated_at: string
}

export type ListingInput = {
  title: string
  description: string
  category: ListingCategory
  quantity: string
  unit: ListingUnit
  price_rwf: string
  district: number
  status: ListingStatus
  source_cycle?: number | null
  source_batch?: number | null
  source_animal?: number | null
}

export type ListingSources = {
  planting_cycles: { id: number; label: string; farm: string; crop: string }[]
  batches: { id: number; label: string; farm: string; species: string }[]
  animals: { id: number; label: string; farm: string; species: string }[]
}

export type InquiryStatus = 'open' | 'answered' | 'closed'
export type Inquiry = {
  id: number
  listing: {
    id: number
    title: string
    photo: Photo | null
    unit: ListingUnit
    price_rwf: string
    status: ListingStatus
  }
  role: 'buyer' | 'seller'
  counterpart: string
  status: InquiryStatus
  quantity_wanted: string | null
  unread: boolean
  last_message_at: string
  created_at: string
  closed_at: string | null
}
export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'countered' | 'withdrawn'
export type Offer = {
  id: number
  from_me: boolean
  proposed_by: 'buyer' | 'seller'
  quantity: string
  unit_price_rwf: string
  total_rwf: string
  note: string
  status: OfferStatus
  can_respond: boolean
  order: number | null
  created_at: string
  responded_at: string | null
}
/** A message in a product chat or a transport chat. */
export type ChatMessage = {
  id: number
  from_me: boolean
  sender: string
  body: string
  forwarded: boolean
  /** The message this one answers, shortened. */
  reply_to: { id: number; from_me: boolean; sender: string; body: string } | null
  reactions: { emoji: string; from_me: boolean }[]
  created_at: string
}
export type MessageInput = { message: string; reply_to?: number }
/** No emoji removes the user's reaction. */
export type ReactionInput = { id: number; emoji: string | null }
export type InquiryListItem = Inquiry & {
  /** The newest thing in the chat; offers carry no text. */
  preview: { kind: 'message' | 'offer'; from_me: boolean; text: string }
}
export type InquiryDetail = Inquiry & {
  available_quantity: string
  messages: ChatMessage[]
  offers: Offer[]
}

export type OrderStatus = 'confirmed' | 'fulfilled' | 'completed' | 'cancelled'
export type OrderAction = 'fulfil' | 'complete' | 'cancel' | 'mark_paid' | 'unmark_paid' | 'finance'
export type Order = {
  id: number
  role: 'buyer' | 'seller'
  counterpart: string
  listing: number
  inquiry: number
  title: string
  category: ListingCategory
  unit: ListingUnit
  quantity: string
  unit_price_rwf: string
  total_rwf: string
  status: OrderStatus
  paid_offline: boolean
  needs_action: boolean
  created_at: string
  updated_at: string
}
export type OrderEvent = {
  id: number
  event:
    | 'created'
    | 'fulfilled'
    | 'completed'
    | 'cancelled'
    | 'marked_paid'
    | 'unmarked_paid'
    | 'finance_posted'
    | 'finance_removed'
  by: 'me' | 'buyer' | 'seller'
  from_status: string
  to_status: string
  note: string
  created_at: string
}
export type OrderDetail = Order & {
  /** Suggested pickup when arranging transport. */
  listing_district: { id: number; name: string; province: number }
  terms: string
  fulfilled_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  cancel_reason: string
  paid_offline_at: string | null
  events: OrderEvent[]
  actions: OrderAction[]
  finance: {
    farm_id: number
    farm_name: string
    transaction_id: number
    kind: 'income' | 'expense'
    category: string
    amount_rwf: string
    date: string
  } | null
}

export type StockKind = 'initial' | 'restock' | 'adjustment' | 'order_reserved' | 'order_released'
export type StockMovement = {
  id: number
  kind: StockKind
  quantity_change: string
  balance_after: string
  order: number | null
  note: string
  created_at: string
}

export type MarketNotifications = {
  buying: number
  selling: number
  total: number
  orders?: { buying: number; selling: number; total: number }
}

export const marketKeys = {
  all: ['market'] as const,
  listings: (query: string) => ['market', 'listings', query] as const,
  listing: (id: number) => ['market', 'listing', id] as const,
  seller: (id: number) => ['market', 'seller', id] as const,
  profile: ['market', 'me', 'profile'] as const,
  myListings: (query: string) => ['market', 'me', 'listings', query] as const,
  myListing: (id: number) => ['market', 'me', 'listing', id] as const,
  sources: ['market', 'me', 'sources'] as const,
  allInquiries: ['market', 'inquiries'] as const,
  inquiries: (query: string) => ['market', 'inquiries', query] as const,
  inquiry: (id: number) => ['market', 'inquiry', id] as const,
  notifications: ['market', 'notifications'] as const,
  orders: (query: string) => ['market', 'orders', query] as const,
  order: (id: number) => ['market', 'order', id] as const,
  stock: (id: number) => ['market', 'me', 'stock', id] as const,
}

function useMarketMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marketKeys.all }),
  })
}

export type ListingFilters = {
  q?: string
  category?: string
  province?: number
  district?: number
  seller?: number
  price_min?: string
  price_max?: string
  ordering?: 'newest' | 'price' | '-price'
  page?: number
}

export function useListings(filters: ListingFilters) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: marketKeys.listings(query),
    queryFn: () => api.get<Paginated<PublicListing>>(`/marketplace/listings/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useListing(id: number) {
  return useQuery({
    queryKey: marketKeys.listing(id),
    queryFn: () => api.get<PublicListing>(`/marketplace/listings/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useSeller(id: number) {
  return useQuery({
    queryKey: marketKeys.seller(id),
    queryFn: () => api.get<PublicSeller>(`/marketplace/sellers/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useMyProfile(enabled = true) {
  return useQuery({
    queryKey: marketKeys.profile,
    queryFn: () => api.get<MyProfile>('/marketplace/me/profile/'),
    enabled,
  })
}

export function useSaveProfile(exists: boolean) {
  return useMarketMutation(
    (input: {
      shop_name: string
      seller_type: SellerType
      description: string
      district: number
    }) =>
      exists
        ? api.patch<MyProfile>('/marketplace/me/profile/', input)
        : api.post<MyProfile>('/marketplace/me/profile/', input),
  )
}

export function useMyListings(status?: ListingStatus) {
  const query = toQuery({ status, page_size: 100 })
  return useQuery({
    queryKey: marketKeys.myListings(query),
    queryFn: () => api.get<Paginated<MyListing>>(`/marketplace/me/listings/${query}`),
  })
}

export function useMyListing(id: number) {
  return useQuery({
    queryKey: marketKeys.myListing(id),
    queryFn: () => api.get<MyListing>(`/marketplace/me/listings/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useSaveListing() {
  return useMarketMutation(({ id, ...input }: Partial<ListingInput> & { id?: number }) =>
    id
      ? api.patch<MyListing>(`/marketplace/me/listings/${id}/`, input)
      : api.post<MyListing>('/marketplace/me/listings/', input),
  )
}

export function useDeleteListing() {
  return useMarketMutation((id: number) => api.delete(`/marketplace/me/listings/${id}/`))
}

export function useUploadPhoto(listingId: number) {
  return useMarketMutation((file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api.upload<Photo>(`/marketplace/me/listings/${listingId}/photos/`, form)
  })
}

export function useDeletePhoto(listingId: number) {
  return useMarketMutation((photoId: number) =>
    api.delete(`/marketplace/me/listings/${listingId}/photos/${photoId}/`),
  )
}

export function useListingSources() {
  return useQuery({
    queryKey: marketKeys.sources,
    queryFn: () => api.get<ListingSources>('/marketplace/me/listing-sources/'),
  })
}

/** Every chat of the user, as buyer and as seller. Refreshes while the page is open. */
export function useInquiries(enabled = true) {
  const query = toQuery({ page_size: 100 })
  return useQuery({
    queryKey: marketKeys.inquiries(query),
    queryFn: () => api.get<Paginated<InquiryListItem>>(`/marketplace/inquiries/${query}`),
    enabled,
    refetchInterval: 15_000,
  })
}

/** The user's own chats, as buyer, about one listing. */
export function useListingChats(listingId: number) {
  const query = toQuery({ role: 'buying', listing: listingId })
  return useQuery({
    queryKey: marketKeys.inquiries(query),
    queryFn: () => api.get<Paginated<InquiryListItem>>(`/marketplace/inquiries/${query}`),
  })
}

/** An open chat; it looks for new messages every few seconds while the tab is visible. */
export function useInquiry(id: number) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: marketKeys.inquiry(id),
    queryFn: async () => {
      const before = queryClient.getQueryData<InquiryDetail>(marketKeys.inquiry(id))
      const data = await api.get<InquiryDetail>(`/marketplace/inquiries/${id}/`)
      // Opening a conversation marks it read on the server; refresh the counters if that changed.
      if (before?.last_message_at !== data.last_message_at) {
        void queryClient.invalidateQueries({ queryKey: marketKeys.notifications })
        void queryClient.invalidateQueries({ queryKey: marketKeys.allInquiries })
      }
      return data
    },
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 5_000,
  })
}

/** Shows the returned chat at once and refreshes the list behind it. */
function useChatMutation<TInput>(fn: (input: TInput) => Promise<InquiryDetail>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (chat) => {
      // A refresh that started earlier would put the old messages back.
      await queryClient.cancelQueries({ queryKey: marketKeys.inquiry(chat.id) })
      queryClient.setQueryData(marketKeys.inquiry(chat.id), chat)
      void queryClient.invalidateQueries({ queryKey: marketKeys.allInquiries })
    },
  })
}

export function useStartInquiry(listingId: number) {
  return useChatMutation((input: { message: string; quantity_wanted?: string | null }) =>
    api.post<InquiryDetail>(`/marketplace/listings/${listingId}/inquiries/`, input),
  )
}

export function useSendMessage(inquiryId: number) {
  return useChatMutation((input: MessageInput) =>
    api.post<InquiryDetail>(`/marketplace/inquiries/${inquiryId}/messages/`, input),
  )
}

export function useReact(inquiryId: number) {
  return useChatMutation(({ id, emoji }: ReactionInput) =>
    api.post<InquiryDetail>(`/marketplace/inquiries/${inquiryId}/messages/${id}/reaction/`, {
      emoji,
    }),
  )
}

export function useCloseInquiry(inquiryId: number) {
  return useMarketMutation(() =>
    api.post<InquiryDetail>(`/marketplace/inquiries/${inquiryId}/close/`),
  )
}

export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: marketKeys.notifications,
    queryFn: () => api.get<MarketNotifications>('/marketplace/notifications/'),
    enabled,
    refetchInterval: 30_000,
  })
}

// --- Offers and orders (Phase 5) ---------------------------------------------------------------
export type OfferInput = { quantity: string; unit_price_rwf: string; note: string }

export function useMakeOffer(inquiryId: number) {
  return useMarketMutation((input: OfferInput) =>
    api.post<InquiryDetail>(`/marketplace/inquiries/${inquiryId}/offers/`, input),
  )
}

export function useOfferAction() {
  return useMarketMutation(
    ({ id, action }: { id: number; action: 'accept' | 'decline' | 'withdraw' }) =>
      api.post<InquiryDetail | OrderDetail>(`/marketplace/offers/${id}/${action}/`),
  )
}

export function useOrders(role: 'buying' | 'selling') {
  const query = toQuery({ role, page_size: 100 })
  return useQuery({
    queryKey: marketKeys.orders(query),
    queryFn: () => api.get<Paginated<Order>>(`/marketplace/orders/${query}`),
  })
}

export function useOrder(id: number) {
  return useQuery({
    queryKey: marketKeys.order(id),
    queryFn: () => api.get<OrderDetail>(`/marketplace/orders/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export type OrderChange =
  | { action: 'fulfil' | 'complete' }
  | { action: 'cancel'; reason: string }
  | { action: 'paid'; paid: boolean }
  | { action: 'finance'; farm: number }
  | { action: 'unfinance' }

export function useOrderChange(orderId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: OrderChange) => {
      const base = `/marketplace/orders/${orderId}`
      switch (change.action) {
        case 'cancel':
          return api.post<OrderDetail>(`${base}/cancel/`, { reason: change.reason })
        case 'paid':
          return api.post<OrderDetail>(`${base}/paid/`, { paid: change.paid })
        case 'finance':
          return api.post<OrderDetail>(`${base}/finance/`, { farm: change.farm })
        case 'unfinance':
          return apiFetch<OrderDetail>(`${base}/finance/`, { method: 'DELETE' })
        default:
          return api.post<OrderDetail>(`${base}/${change.action}/`)
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: marketKeys.all })
      // A linked Finance entry may have been added or voided.
      void queryClient.invalidateQueries({ queryKey: ['farms'] })
    },
  })
}

export function useStock(listingId: number) {
  return useQuery({
    queryKey: marketKeys.stock(listingId),
    queryFn: () =>
      api.get<Paginated<StockMovement>>(
        `/marketplace/me/listings/${listingId}/stock/?page_size=50`,
      ),
  })
}

export function useRecordStock(listingId: number) {
  return useMarketMutation(
    (input: { kind: 'restock' | 'adjustment'; quantity_change: string; note: string }) =>
      api.post<StockMovement>(`/marketplace/me/listings/${listingId}/stock/`, input),
  )
}

export function placeLabel(place: Place): string {
  return `${place.district.name}, ${serverName(place.province.name)}`
}

/** "40 crates", "1 crate", "2,000 kg" (display only). */
export function unitAmount(quantity: string, unit: string, t: TFunction, language: string): string {
  const n = Number(quantity)
  const value = new Intl.NumberFormat(intlLocale(language), {
    maximumFractionDigits: 3,
  }).format(n)
  return t(`listingUnitCount.${unit}`, { count: n, value })
}
