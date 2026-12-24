import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import type { OrderDetail } from '@/features/marketplace/api'

import { useTransportRequests } from './api'
import { RequestList } from './parts'

/**
 * Transport for one marketplace order: the viewer's own requests, and a way to choose a company.
 * The other side of the sale and the transport company don't see this link.
 */
export function OrderTransport({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const requests = useTransportRequests('requester', order.id)
  const sent = requests.data?.results ?? []
  const open = order.status === 'confirmed' || order.status === 'fulfilled'
  const booked = sent.some((r) => ['scheduled', 'picked_up', 'delivered'].includes(r.status))
  if (!open && sent.length === 0) return null

  const { id, province } = order.listing_district
  return (
    <section
      aria-labelledby="transport-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <h2 id="transport-title" className="font-bold">
        {t('transport.choose.title')}
      </h2>
      {requests.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
      {requests.isError && <LoadError onRetry={() => void requests.refetch()} />}
      {sent.length > 0 && <RequestList requests={sent} />}
      {requests.isSuccess && open && !booked && (
        <>
          <p className="text-muted-foreground text-sm">{t('transport.choose.body')}</p>
          <Link
            to={`/transport?order=${order.id}&province=${province}&district=${id}`}
            className={buttonVariants({ variant: sent.length > 0 ? 'outline' : 'default' })}
          >
            {t(sent.length > 0 ? 'transport.choose.another' : 'transport.choose.action')}
          </Link>
        </>
      )}
    </section>
  )
}
