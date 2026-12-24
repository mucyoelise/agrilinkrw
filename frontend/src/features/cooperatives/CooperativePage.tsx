import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { isApiError } from '@/lib/api'
import { formatKigaliDateTime } from '@/lib/format'

import { useAnnouncements, useCooperative } from './api'

/** What members read: details, collection centres and announcements. */
export function CooperativePage() {
  const { t } = useTranslation()
  const id = Number(useParams().cooperativeId)
  const cooperative = useCooperative(id)
  const { data } = cooperative
  return (
    <div className="max-w-4xl space-y-6">
      <Link
        to="/cooperatives"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('coop.mine.title')}
      </Link>
      {cooperative.isPending && <LoadingState shape="detail" label={t('common.loading')} />}
      {cooperative.isError &&
        (isApiError(cooperative.error, 404) ? (
          <Alert variant="error">{t('coop.notFound')}</Alert>
        ) : (
          <LoadError onRetry={() => void cooperative.refetch()} />
        ))}
      {data && (
        <>
          <div>
            <h1 className="text-2xl font-bold">{data.name}</h1>
            <p className="text-muted-foreground text-sm">
              {[data.address, data.district.name, data.district.province]
                .filter(Boolean)
                .join(', ')}
            </p>
            {data.description && <p className="mt-2 max-w-prose text-sm">{data.description}</p>}
          </div>
          <Announcements id={data.id} />
          <section aria-labelledby="centres-title" className="space-y-3">
            <h2 id="centres-title" className="text-lg font-bold">
              {t('coop.centres.title')}
            </h2>
            {data.centres.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t('coop.centres.empty')}</p>
            ) : (
              <ul className="bg-card divide-y rounded-lg border shadow-sm">
                {data.centres.map((centre) => (
                  <li key={centre.id} className="p-4 text-sm">
                    <p className="font-bold">{centre.name}</p>
                    <p className="text-muted-foreground">
                      {centre.address}, {centre.district_detail.name}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Announcements({ id }: { id: number }) {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(1)
  const list = useAnnouncements(id, page)
  return (
    <section aria-labelledby="announcements-title" className="space-y-3">
      <h2 id="announcements-title" className="text-lg font-bold">
        {t('coop.announcements.title')}
      </h2>
      {list.isPending && <LoadingState label={t('common.loading')} />}
      {list.isError && <LoadError onRetry={() => void list.refetch()} />}
      {list.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('coop.announcements.empty')}</p>
      )}
      {list.data && list.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {list.data.results.map((item) => (
              <li key={item.id} className="space-y-1 p-4 text-sm">
                <h3 className="text-base font-bold break-words">{item.title}</h3>
                <p className="text-muted-foreground text-xs">
                  {formatKigaliDateTime(item.created_at, i18n.language)}
                </p>
                <p className="max-w-prose break-words whitespace-pre-line">{item.body}</p>
              </li>
            ))}
          </ul>
          <Pager page={page} count={list.data.count} pageSize={20} onPage={setPage} />
        </>
      )}
    </section>
  )
}
