import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { filterControlClass, filterLabelClass, Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { useAreas } from '@/features/farms/api'
import { serverName } from '@/i18n/serverNames'
import { cn } from '@/lib/utils'

import { INPUT_CATEGORIES, PRODUCE_CATEGORIES, useListings, type ListingFilters } from './api'
import { ListingCard } from './parts'

const ORDERINGS = ['newest', 'price', '-price'] as const

/** Public catalog: anyone can search; contacting a seller needs an account. */
export function MarketPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const filters: ListingFilters = {
    q: params.get('q') ?? undefined,
    category: params.get('category') ?? undefined,
    province: Number(params.get('province')) || undefined,
    district: Number(params.get('district')) || undefined,
    price_max: params.get('price_max') ?? undefined,
    ordering: ORDERINGS.find((o) => o === params.get('ordering')) ?? undefined,
    page: Number(params.get('page')) || 1,
  }
  const listings = useListings(filters)
  const provinces = useAreas(null, 'province')
  const districts = useAreas(filters.province ?? null)
  const [q, setQ] = useState(filters.q ?? '')

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value)
      else merged.delete(key)
    }
    if (!('page' in next)) merged.delete('page')
    setParams(merged, { replace: true })
  }

  function search(event: FormEvent) {
    event.preventDefault()
    update({ q: q.trim() || null })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('market.title')}</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{t('market.description')}</p>
        </div>
        {user && (
          <div className="flex flex-wrap gap-2">
            <Link to="/market/selling" className={buttonVariants()}>
              {t('market.sell')}
            </Link>
            <Link to="/messages" className={buttonVariants({ variant: 'outline' })}>
              {t('messages.title')}
            </Link>
          </div>
        )}
      </div>

      <form role="search" onSubmit={search} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="market-q">
          {t('market.search.label')}
        </label>
        <Input
          id="market-q"
          type="search"
          className="max-w-md flex-1 basis-56"
          placeholder={t('market.search.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="submit">{t('market.search.submit')}</Button>
      </form>

      <div className="flex flex-wrap gap-3 text-sm">
        <label className={filterLabelClass}>
          <span className="text-muted-foreground">{t('market.filters.category')}</span>
          <Select
            className={cn(filterControlClass, 'sm:w-52')}
            value={filters.category ?? ''}
            onChange={(e) => update({ category: e.target.value || null })}
          >
            <option value="">{t('market.filters.all')}</option>
            <option value="produce">{t('market.filters.produce')}</option>
            <option value="inputs">{t('market.filters.inputs')}</option>
            <optgroup label={t('market.filters.produce')}>
              {PRODUCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`listingCategories.${c}`)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('market.filters.inputs')}>
              {INPUT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`listingCategories.${c}`)}
                </option>
              ))}
            </optgroup>
          </Select>
        </label>
        <label className={filterLabelClass}>
          <span className="text-muted-foreground">{t('location.province')}</span>
          <Select
            className={cn(filterControlClass, 'sm:w-44')}
            value={filters.province ?? ''}
            onChange={(e) => update({ province: e.target.value || null, district: null })}
          >
            <option value="">{t('market.filters.allRwanda')}</option>
            {(provinces.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {serverName(p.name)}
              </option>
            ))}
          </Select>
        </label>
        {filters.province && (
          <label className={filterLabelClass}>
            <span className="text-muted-foreground">{t('location.district')}</span>
            <Select
              className={cn(filterControlClass, 'sm:w-40')}
              value={filters.district ?? ''}
              onChange={(e) => update({ district: e.target.value || null })}
            >
              <option value="">{t('market.filters.allDistricts')}</option>
              {(districts.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <label className={filterLabelClass}>
          <span className="text-muted-foreground">{t('market.filters.maxPrice')}</span>
          <Input
            inputMode="decimal"
            className={cn(filterControlClass, 'sm:w-28')}
            defaultValue={filters.price_max ?? ''}
            onBlur={(e) => update({ price_max: e.target.value.replace(/[\s,]/g, '') || null })}
          />
        </label>
        <label className={filterLabelClass}>
          <span className="text-muted-foreground">{t('market.filters.sort')}</span>
          <Select
            className={cn(filterControlClass, 'sm:w-44')}
            value={filters.ordering ?? 'newest'}
            onChange={(e) =>
              update({ ordering: e.target.value === 'newest' ? null : e.target.value })
            }
          >
            {ORDERINGS.map((o) => (
              <option key={o} value={o}>
                {t(`market.filters.orderings.${o}`)}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {listings.isPending && <LoadingState shape="cards" label={t('common.loading')} />}
      {listings.isError && <LoadError onRetry={() => void listings.refetch()} />}
      {listings.data?.count === 0 && (
        <EmptyState
          title={t('market.empty.title')}
          body={t('market.empty.body')}
          action={
            user && (
              <Link to="/market/selling" className={buttonVariants()}>
                {t('market.sell')}
              </Link>
            )
          }
        />
      )}
      {listings.data && listings.data.count > 0 && (
        <>
          <h2 className="text-muted-foreground text-sm font-normal" aria-live="polite">
            {t('market.resultCount', { count: listings.data.count })}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
            {listings.data.results.map((listing) => (
              <li key={listing.id}>
                <ListingCard listing={listing} />
              </li>
            ))}
          </ul>
          <Pager
            page={filters.page ?? 1}
            count={listings.data.count}
            pageSize={20}
            onPage={(p) => update({ page: String(p) })}
          />
        </>
      )}
      <p className="text-muted-foreground text-xs">{t('market.disclaimer')}</p>
    </div>
  )
}
