import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  makeActivity,
  makeDashboard,
  makeFarm,
  makePlot,
  makeSummary,
  makeTransaction,
  makeUser,
} from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const me = makeUser({ id: 1 })

function farmRoutes(role: 'owner' | 'manager' | 'worker' = 'owner'): Routes {
  const farm = makeFarm({ my_role: role })
  return {
    'GET /auth/me/': [200, me],
    'GET /farms/?page_size=100': [200, paginated([farm])],
    'GET /farms/10/': [200, farm],
  }
}

const noPlots: Routes = { 'GET /farms/10/plots/?page_size=100': [200, paginated([])] }

describe('farm dashboard', () => {
  it('shows an empty new farm with a getting-started checklist and zero figures', async () => {
    mockApi({ ...farmRoutes(), 'GET /farms/10/dashboard/': [200, makeDashboard()] })
    renderRoute('/farms/10')

    expect(await screen.findByRole('heading', { name: 'Getting started' })).toBeInTheDocument()
    expect(screen.getByText('1 of 7 done')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Getting started' })).getByRole('link', {
        name: /Register your animals/,
      }),
    ).toHaveAttribute('href', '/farms/10/livestock')
    expect(screen.getByText('None registered yet')).toBeInTheDocument()
    const checklist = screen.getByRole('region', { name: 'Getting started' })
    expect(within(checklist).getByRole('link', { name: /Start a planting cycle/ })).toHaveAttribute(
      'href',
      '/farms/10/crops/new',
    )
    expect(screen.getByRole('link', { name: /Add your first plot/ })).toHaveAttribute(
      'href',
      '/farms/10/plots/new',
    )
    expect(screen.getByText(/Nothing planned for the next 7 days/)).toBeInTheDocument()
    expect(screen.getByText('Net, last 30 days')).toBeInTheDocument()
    expect(screen.getByText('0 ha in total · 0 crops growing')).toBeInTheDocument()

    // Finance covers all farms, so it is in the main menu and not in each farm's sections.
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Farm finance' })).toHaveAttribute(
      'href',
      '/finance',
    )
    const quick = screen.getByRole('region', { name: 'Record something' })
    expect(within(quick).getByRole('link', { name: 'Record an expense' })).toBeInTheDocument()
    expect(within(quick).getByRole('link', { name: 'Add a plot' })).toBeInTheDocument()
  })

  it('shows figures from the API and hides the checklist once everything is done', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/': [200, makeFarm({ member_count: 2 })],
      'GET /farms/10/dashboard/': [
        200,
        makeDashboard({
          plots: { count: 3, total_area_hectares: '2.0000' },
          crops: { total_cycles: 2, growing_cycles: 1, harvests_last_30_days: 0 },
          livestock: {
            head_count: 232,
            animals: 2,
            active_batches: 2,
            by_species: [
              { species: { id: 1, name: 'Cattle' }, total: 2 },
              { species: { id: 5, name: 'Chicken' }, total: 230 },
            ],
          },
          activities: { total: 4, due_today: 1, overdue: 1, upcoming: 2, done_last_30_days: 1 },
          agenda: [makeActivity({ id: 5, title: 'Spray maize' })],
          overdue: [makeActivity({ id: 6, title: 'Mend fence', date: '2026-11-19' })],
          finance: {
            ...makeSummary({ income: '120000.00', expense: '45000.50', net: '74999.50' }),
            all_time_transaction_count: 2,
          },
        }),
      ],
    })
    renderRoute('/farms/10')

    expect(await screen.findByText('2 ha in total · 1 crop growing')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Getting started' })).not.toBeInTheDocument()
    expect(screen.getByText('2 more in the next 6 days')).toBeInTheDocument()
    expect(screen.getByText('Cattle 2 · Chicken 230')).toBeInTheDocument()
    expect(screen.getByText(/74,999\.50/)).toBeInTheDocument()
    const attention = screen.getByRole('region', { name: 'Needs attention' })
    expect(within(attention).getByText('Mend fence')).toBeInTheDocument()
    const week = screen.getByRole('region', { name: 'This week' })
    expect(within(week).getByText('Spray maize')).toBeInTheDocument()
  })

  it('lets members tick off a task from the week view', async () => {
    const user = userEvent.setup()
    let done = false
    const { calls } = mockApi({
      ...farmRoutes('worker'),
      'GET /farms/10/dashboard/': () => [
        200,
        makeDashboard({
          my_role: 'worker',
          finance: null,
          activities: {
            total: 1,
            due_today: done ? 0 : 1,
            overdue: 0,
            upcoming: 0,
            done_last_30_days: 0,
          },
          agenda: done ? [] : [makeActivity({ created_by: { id: 99, full_name: 'Owner' } })],
        }),
      ],
      'PATCH /farms/10/activities/5/': () => {
        done = true
        return [200, makeActivity({ status: 'done' })]
      },
    })
    renderRoute('/farms/10')

    await user.click(await screen.findByRole('checkbox', { name: 'Mark “Weed the beans” as done' }))

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: /Weed the beans/ })).not.toBeInTheDocument(),
    )
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'done' })
    // The dashboard was refetched from the API after the change.
    expect(calls.filter((c) => c.path === '/farms/10/dashboard/').length).toBe(2)
  })

  it('shows workers no finance figures or finance actions', async () => {
    mockApi({
      ...farmRoutes('worker'),
      'GET /farms/10/dashboard/': [200, makeDashboard({ my_role: 'worker', finance: null })],
    })
    renderRoute('/farms/10')

    expect(await screen.findByText('Activities recorded')).toBeInTheDocument()
    expect(screen.queryByText('Net, last 30 days')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Finance' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Record an expense' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add a plot' })).not.toBeInTheDocument()
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument()
  })

  it('shows a retry button when the dashboard fails to load', async () => {
    mockApi({ ...farmRoutes(), 'GET /farms/10/dashboard/': [500, {}] })
    renderRoute('/farms/10')
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('plots', () => {
  it('validates a new plot before calling the API, then creates it', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      ...noPlots,
      'POST /farms/10/plots/': (body) => [201, makePlot(body as object)],
    })
    const { router } = renderRoute('/farms/10/plots/new')

    await user.click(await screen.findByRole('button', { name: 'Add plot' }))
    expect(screen.getAllByText('This field is required.')).toHaveLength(2)
    await user.type(screen.getByLabelText('Size'), '0')
    await user.click(screen.getByRole('button', { name: 'Add plot' }))
    expect(screen.getByText('Enter a size greater than zero.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)

    await user.type(screen.getByLabelText('Plot name'), ' Valley plot ')
    await user.clear(screen.getByLabelText('Size'))
    await user.type(screen.getByLabelText('Size'), '50')
    await user.selectOptions(screen.getByLabelText('Unit'), 'are')
    await user.click(screen.getByRole('button', { name: 'Add plot' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/10/plots'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      name: 'Valley plot',
      area_value: '50',
      area_unit: 'are',
      notes: '',
    })
  })

  it('shows server validation errors on the right field', async () => {
    const user = userEvent.setup()
    mockApi({
      ...farmRoutes(),
      'POST /farms/10/plots/': [400, { name: ['This farm already has a plot with this name.'] }],
    })
    renderRoute('/farms/10/plots/new')

    await user.type(await screen.findByLabelText('Plot name'), 'Hill')
    await user.type(screen.getByLabelText('Size'), '1')
    await user.click(screen.getByRole('button', { name: 'Add plot' }))

    expect(
      await screen.findByText('This farm already has a plot with this name.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Plot name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('lists plots with converted areas, and archives after confirmation', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/plots/?page_size=100': [200, paginated([makePlot()])],
      'DELETE /farms/10/plots/3/': [204],
    })
    renderRoute('/farms/10/plots')

    expect(await screen.findByText('Valley plot')).toBeInTheDocument()
    expect(screen.getByText(/50 ares/)).toBeInTheDocument()
    expect(screen.getByText(/0\.5 ha/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Archive Valley plot' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
  })

  it('gives workers a read-only plot list', async () => {
    mockApi({ ...farmRoutes('worker'), ...noPlots })
    renderRoute('/farms/10/plots')

    expect(await screen.findByText(/has not added any plots yet/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Add/ })).not.toBeInTheDocument()
  })

  it('does not show the plot form to workers', async () => {
    mockApi({ ...farmRoutes('worker') })
    renderRoute('/farms/10/plots/new')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Only farm owners and managers/)
  })
})

describe('activities', () => {
  it('records work done on a plot', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes('worker'),
      'GET /farms/10/plots/?page_size=100': [200, paginated([makePlot()])],
      'POST /farms/10/activities/': (body) => [201, makeActivity(body as object)],
      'GET /farms/10/activities/?status=done&ordering=-date&page=1': [200, paginated([])],
    })
    const { router } = renderRoute('/farms/10/activities/new?status=done')

    expect(await screen.findByRole('heading', { name: 'Record work done' })).toBeInTheDocument()
    expect(screen.getByLabelText('Already done')).toBeChecked()
    await user.type(screen.getByLabelText('What was done or needs doing?'), 'Weeded beans')
    await user.selectOptions(screen.getByLabelText('Type of work'), 'weeding')
    await user.clear(screen.getByLabelText('Date'))
    await user.type(screen.getByLabelText('Date'), '2026-11-20')
    await user.selectOptions(await screen.findByLabelText(/^Plot/), '3')
    await user.click(screen.getByRole('button', { name: 'Save activity' }))

    await waitFor(() => expect(router.state.location.search).toBe('?view=done'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      title: 'Weeded beans',
      category: 'weeding',
      date: '2026-11-20',
      status: 'done',
      details: '',
      plot: 3,
    })
  })

  it('offers workers edit actions only on activities they recorded', async () => {
    mockApi({
      ...farmRoutes('worker'),
      ...noPlots,
      'GET /farms/10/activities/?status=planned&ordering=date&page=1': [
        200,
        paginated([
          makeActivity({ id: 5, title: 'Mine' }),
          makeActivity({ id: 6, title: 'Theirs', created_by: { id: 99, full_name: 'Owner' } }),
        ]),
      ],
    })
    renderRoute('/farms/10/activities')

    expect(await screen.findByRole('link', { name: 'Edit “Mine”' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Edit “Theirs”' })).not.toBeInTheDocument()
    // Anyone may tick off a task.
    expect(screen.getByRole('checkbox', { name: 'Mark “Theirs” as done' })).toBeInTheDocument()
  })

  it('switches views and shows the matching empty state', async () => {
    const user = userEvent.setup()
    mockApi({
      ...farmRoutes(),
      ...noPlots,
      'GET /farms/10/activities/?status=planned&ordering=date&page=1': [200, paginated([])],
      'GET /farms/10/activities/?status=done&ordering=-date&page=1': [200, paginated([])],
    })
    const { router } = renderRoute('/farms/10/activities')

    expect(await screen.findByText('Nothing to do')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Done' }))
    expect(await screen.findByText('No work recorded yet')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?view=done')
  })
})

describe('finance', () => {
  it('records an expense with an exact decimal amount', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes('manager'),
      ...noPlots,
      'POST /farms/10/transactions/': (body) => [201, makeTransaction(body as object)],
    })
    const { router } = renderRoute('/farms/10/finance/new?kind=expense')

    const category = await screen.findByLabelText('Category')
    expect(within(category).queryByRole('option', { name: 'Crop sale' })).not.toBeInTheDocument()
    await user.selectOptions(category, 'fertilizer')
    await user.type(screen.getByLabelText('Amount (RWF)'), '12.345')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(screen.getByText(/at most 2 decimals/)).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)

    await user.clear(screen.getByLabelText('Amount (RWF)'))
    await user.type(screen.getByLabelText('Amount (RWF)'), '15,000.50')
    await user.type(screen.getByLabelText(/^Note/), 'NPK, 2 bags')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/10/finance'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      kind: 'expense',
      category: 'fertilizer',
      amount_rwf: '15000.50',
      description: 'NPK, 2 bags',
      plot: null,
    })
  })

  it('clears a category that does not fit the chosen type', async () => {
    const user = userEvent.setup()
    mockApi({ ...farmRoutes(), ...noPlots })
    renderRoute('/farms/10/finance/new')

    await user.selectOptions(await screen.findByLabelText('Category'), 'seeds')
    await user.click(screen.getByLabelText('Income'))
    expect(screen.getByLabelText('Category')).toHaveValue('')
    expect(
      within(screen.getByLabelText('Category')).getByRole('option', { name: 'Crop sale' }),
    ).toBeInTheDocument()
  })

  it('shows totals from the API and voids an entry after confirmation', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const range = 'date_from=2026-10-23&date_to=2026-11-21'
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-21T10:00:00Z') })
    try {
      const { calls } = mockApi({
        ...farmRoutes(),
        [`GET /farms/10/financial-summary/?${range}`]: [
          200,
          makeSummary({
            income: '120000.00',
            expense: '15000.00',
            net: '105000.00',
            transaction_count: 2,
            by_category: [
              { kind: 'expense', category: 'fertilizer', total: '15000.00', count: 1 },
              { kind: 'income', category: 'crop_sale', total: '120000.00', count: 1 },
            ],
          }),
        ],
        [`GET /farms/10/transactions/?${range}&page=1`]: [200, paginated([makeTransaction()])],
        'DELETE /farms/10/transactions/7/': [204],
      })
      renderRoute('/farms/10/finance')

      expect(await screen.findByText(/105,000/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Expenses by category' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /Void entry of RWF\s15,000/ }))
      await waitFor(() =>
        expect(
          calls.some((c) => c.method === 'DELETE' && c.path === '/farms/10/transactions/7/'),
        ).toBe(true),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('never requests finance data for workers', async () => {
    const { calls } = mockApi({ ...farmRoutes('worker') })
    renderRoute('/farms/10/finance')

    expect(await screen.findByRole('alert')).toHaveTextContent(/Only farm owners and managers/)
    expect(calls.some((c) => /transactions|financial-summary/.test(c.path))).toBe(false)
  })
})
