import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  beansType,
  maizeType,
  makeCycle,
  makeFarm,
  makePlot,
  makeSummary,
  makeTransaction,
  makeUser,
} from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

function farmRoutes(role: 'owner' | 'manager' | 'worker' = 'owner'): Routes {
  const farm = makeFarm({ my_role: role })
  return {
    'GET /auth/me/': [200, makeUser({ id: 1 })],
    'GET /farms/?page_size=100': [200, paginated([farm])],
    'GET /farms/10/': [200, farm],
  }
}

const cycleRecords: Routes = {
  'GET /farms/10/planting-cycles/4/inputs/?page_size=100': [200, paginated([])],
  'GET /farms/10/planting-cycles/4/harvests/?page_size=100': [200, paginated([])],
}

describe('planting cycles', () => {
  it('shows an empty state with a start button for owners', async () => {
    mockApi({ ...farmRoutes(), 'GET /farms/10/planting-cycles/?page=1': [200, paginated([])] })
    renderRoute('/farms/10/crops')

    expect(await screen.findByText('No planting cycles yet')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Start a planting cycle' })[0]).toHaveAttribute(
      'href',
      '/farms/10/crops/new',
    )
    const nav = screen.getByRole('navigation', { name: 'Ubumwe Farm sections' })
    expect(within(nav).getByRole('link', { name: 'Crops' })).toBeInTheDocument()
  })

  it('lists cycles with harvest totals in separate units and recorded profit', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/planting-cycles/?page=1': [
        200,
        paginated([
          makeCycle({
            harvest_totals: [
              { unit: 'bag', quantity: '3' },
              { unit: 'kg', quantity: '570.5' },
            ],
            finance: {
              currency: 'RWF',
              recorded_cost: '67500.50',
              recorded_income: '420000.00',
              profit: '352499.50',
              entry_count: 3,
            },
          }),
        ]),
      ],
    })
    renderRoute('/farms/10/crops')

    expect(await screen.findByText('Maize (ZM 607)')).toBeInTheDocument()
    expect(screen.getByText('3 bags + 570.5 kg')).toBeInTheDocument()
    expect(screen.getByText(/352,499\.50/)).toBeInTheDocument()
  })

  it('starts a planting cycle', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/crop-types/': [200, [beansType, maizeType]],
      'GET /farms/10/plots/?page_size=100': [200, paginated([makePlot()])],
      'POST /farms/10/planting-cycles/': [201, makeCycle()],
      'GET /farms/10/planting-cycles/4/': [200, makeCycle()],
      ...cycleRecords,
    })
    const { router } = renderRoute('/farms/10/crops/new')

    await user.click(await screen.findByRole('button', { name: 'Start cycle' }))
    expect(screen.getAllByText('This field is required.')).toHaveLength(2)

    await user.selectOptions(screen.getByLabelText('Crop'), '1')
    await user.type(screen.getByLabelText(/^Variety/), 'ZM 607')
    await waitFor(() =>
      expect(within(screen.getByLabelText('Plot')).getAllByRole('option')).toHaveLength(2),
    )
    await user.selectOptions(screen.getByLabelText('Plot'), '3')
    await user.selectOptions(screen.getByLabelText('Season'), 'A')
    await user.clear(screen.getByLabelText('Year'))
    await user.type(screen.getByLabelText('Year'), '2026')
    await user.clear(screen.getByLabelText('Planted on'))
    await user.type(screen.getByLabelText('Planted on'), '2026-09-15')
    await user.click(screen.getByRole('button', { name: 'Start cycle' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/10/crops/4'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      crop_type: 1,
      variety: 'ZM 607',
      plot: 3,
      season: 'A',
      season_year: 2026,
      planting_date: '2026-09-15',
      expected_harvest_date: null,
      status: 'growing',
    })
  })

  it('asks for a plot first when the farm has none', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/crop-types/': [200, [maizeType]],
      'GET /farms/10/plots/?page_size=100': [200, paginated([])],
    })
    renderRoute('/farms/10/crops/new')
    expect(await screen.findByText(/Add a plot first/)).toBeInTheDocument()
  })
})

describe('planting cycle detail', () => {
  it('records a harvest and a costed input, and shows recorded money', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/planting-cycles/4/': [200, makeCycle()],
      ...cycleRecords,
      'POST /farms/10/planting-cycles/4/harvests/': (body) => [201, { id: 1, ...(body as object) }],
      'POST /farms/10/planting-cycles/4/inputs/': (body) => [201, { id: 1, ...(body as object) }],
    })
    renderRoute('/farms/10/crops/4')

    expect(await screen.findByRole('heading', { name: 'Recorded money' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Record a sale' })).toHaveAttribute(
      'href',
      '/farms/10/finance/new?kind=income&cycle=4',
    )

    const harvestForm = screen.getByRole('form', { name: 'Record a harvest' })
    await user.type(within(harvestForm).getByLabelText('Quantity'), '450,5')
    await user.click(within(harvestForm).getByRole('button', { name: 'Save harvest' }))
    await waitFor(() =>
      expect(calls.some((c) => c.path.endsWith('/harvests/') && c.method === 'POST')).toBe(true),
    )
    expect(
      calls.find((c) => c.path.endsWith('/harvests/') && c.method === 'POST')!.body,
    ).toMatchObject({
      quantity: '450.5',
      unit: 'kg',
    })

    const inputForm = screen.getByRole('form', { name: 'Record an input' })
    await user.selectOptions(within(inputForm).getByLabelText('Type'), 'fertilizer')
    await user.type(within(inputForm).getByLabelText('Product'), 'NPK 17-17-17')
    await user.type(within(inputForm).getByLabelText('Quantity'), '2')
    await user.selectOptions(within(inputForm).getByLabelText('Unit'), 'bag')
    await user.type(within(inputForm).getByLabelText(/^Cost \(RWF\)/), '30,000')
    await user.click(within(inputForm).getByRole('button', { name: 'Save input' }))
    await waitFor(() =>
      expect(calls.some((c) => c.path.endsWith('/inputs/') && c.method === 'POST')).toBe(true),
    )
    expect(
      calls.find((c) => c.path.endsWith('/inputs/') && c.method === 'POST')!.body,
    ).toMatchObject({
      input_type: 'fertilizer',
      product_name: 'NPK 17-17-17',
      quantity: '2',
      unit: 'bag',
      cost_rwf: '30000',
    })
  })

  it('gives workers no money figures and no cost field', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes('worker'),
      'GET /farms/10/planting-cycles/4/': [200, makeCycle({ finance: null })],
      ...cycleRecords,
      'POST /farms/10/planting-cycles/4/inputs/': (body) => [201, { id: 1, ...(body as object) }],
    })
    renderRoute('/farms/10/crops/4')

    const inputForm = await screen.findByRole('form', { name: 'Record an input' })
    expect(screen.queryByRole('heading', { name: 'Recorded money' })).not.toBeInTheDocument()
    expect(within(inputForm).queryByLabelText(/Cost/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()

    await user.selectOptions(within(inputForm).getByLabelText('Type'), 'seed')
    await user.type(within(inputForm).getByLabelText('Product'), 'Bean seed')
    await user.type(within(inputForm).getByLabelText('Quantity'), '10')
    await user.click(within(inputForm).getByRole('button', { name: 'Save input' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')!.body).not.toHaveProperty('cost_rwf')
  })
})

describe('crop finance links', () => {
  it('locks entries posted from a crop input in the finance list', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/financial-summary/?date_from=2026-10-23&date_to=2026-11-21': [
        200,
        makeSummary(),
      ],
      'GET /farms/10/transactions/?date_from=2026-10-23&date_to=2026-11-21&page=1': [
        200,
        paginated([
          makeTransaction({
            source: 'crop_input',
            planting_cycle: { id: 4, label: 'Maize (ZM 607) · Valley plot · 2026A' },
            origin: {
              kind: 'planting_cycle',
              id: 4,
              label: 'Maize (ZM 607) · Valley plot · 2026A',
            },
          }),
        ]),
      ],
    })
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-21T10:00:00Z') })
    try {
      renderRoute('/farms/10/finance')
      const link = await screen.findByRole('link', { name: 'From a crop input' })
      expect(link).toHaveAttribute('href', '/farms/10/crops/4')
      expect(screen.getByText(/Maize \(ZM 607\) · Valley plot · 2026A/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Void entry/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('links a sale to the planting cycle it was opened from', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/plots/?page_size=100': [200, paginated([makePlot()])],
      'GET /farms/10/planting-cycles/?page_size=100': [200, paginated([makeCycle()])],
      'POST /farms/10/transactions/': (body) => [201, makeTransaction(body as object)],
      'GET /farms/10/planting-cycles/4/': [200, makeCycle()],
      ...cycleRecords,
    })
    const { router } = renderRoute('/farms/10/finance/new?kind=income&cycle=4')

    await waitFor(() => expect(screen.getByLabelText(/^Planting cycle/)).toHaveValue('4'))
    expect(screen.queryByLabelText(/^Plot/)).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Category'), 'crop_sale')
    await user.type(screen.getByLabelText('Amount (RWF)'), '420000')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/10/crops/4'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      kind: 'income',
      category: 'crop_sale',
      amount_rwf: '420000',
      planting_cycle: 4,
      plot: null,
    })
  })
})

describe('season summary', () => {
  it('is not available to workers', async () => {
    const { calls } = mockApi({ ...farmRoutes('worker') })
    renderRoute('/farms/10/crops/summary')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Only farm owners and managers/)
    expect(calls.some((c) => c.path.includes('crop-summary'))).toBe(false)
  })

  it('shows totals and a row per cycle', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/crop-summary/': [
        200,
        {
          season_year: null,
          season: '',
          totals: {
            currency: 'RWF',
            recorded_cost: '150.00',
            recorded_income: '400.00',
            profit: '250.00',
            entry_count: 0,
            cycle_count: 1,
          },
          harvest_by_crop: [{ crop: 'Maize', unit: 'kg', quantity: '15.5' }],
          cycles: [makeCycle()],
          seasons: ['2026A'],
        },
      ],
    })
    renderRoute('/farms/10/crops/summary')

    const table = await screen.findByRole('table', { name: /recorded costs, income and profit/ })
    expect(within(table).getByRole('link', { name: 'Maize (ZM 607)' })).toBeInTheDocument()
    expect(screen.getByText(/RWF\s250/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '2026A' })).toBeInTheDocument()
  })
})
