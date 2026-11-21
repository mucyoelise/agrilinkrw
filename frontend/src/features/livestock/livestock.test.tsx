import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  cattleSpecies,
  chickenSpecies,
  makeAnimal,
  makeBatch,
  makeFarm,
  makeSummary,
  makeTransaction,
  makeUser,
} from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

function farmRoutes(
  role: 'owner' | 'manager' | 'worker' = 'owner',
  farmType = 'livestock',
): Routes {
  const farm = makeFarm({ my_role: role, farm_type: farmType as 'livestock' })
  return {
    'GET /auth/me/': [200, makeUser({ id: 1 })],
    'GET /farms/?page_size=100': [200, paginated([farm])],
    'GET /farms/10/': [200, farm],
  }
}

const emptySummary = {
  by_species: [],
  head_count: 0,
  animals: 0,
  active_batches: 0,
  last_30_days: {},
}

describe('livestock overview', () => {
  it('shows empty states and the right sections for a livestock farm', async () => {
    const user = userEvent.setup()
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/livestock-summary/': [200, emptySummary],
      'GET /farms/10/animals/?status=active&page=1': [200, paginated([])],
      'GET /farms/10/batches/?page=1': [200, paginated([])],
    })
    renderRoute('/farms/10/livestock')

    expect(await screen.findByText('No animals registered')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Ubumwe Farm sections' })
    expect(within(nav).getByRole('link', { name: 'Livestock' })).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Crops' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Batches and flocks' }))
    expect(await screen.findByText('No batches yet')).toBeInTheDocument()
  })

  it('shows head counts per species without double counting', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/livestock-summary/': [
        200,
        {
          ...emptySummary,
          head_count: 232,
          by_species: [
            { species: { id: 1, name: 'Cattle' }, animals: 2, in_batches: 0, total: 2 },
            { species: { id: 5, name: 'Chicken' }, animals: 0, in_batches: 230, total: 230 },
          ],
        },
      ],
      'GET /farms/10/animals/?status=active&page=1': [200, paginated([makeAnimal()])],
    })
    renderRoute('/farms/10/livestock')

    expect(await screen.findByText('232 animals')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Cattle #015 \(Gatare\)/ })).toHaveAttribute(
      'href',
      '/farms/10/livestock/animals/21',
    )
  })

  it('hides livestock on crop farms', async () => {
    mockApi({
      ...farmRoutes('owner', 'crop'),
      'GET /farms/10/dashboard/': [200, {}],
    })
    renderRoute('/farms/10/plots')
    const nav = await screen.findByRole('navigation', { name: 'Ubumwe Farm sections' })
    expect(within(nav).queryByRole('link', { name: 'Livestock' })).not.toBeInTheDocument()
  })
})

describe('registering animals', () => {
  it('registers Cow #015 with a purchase price', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/species/': [200, [cattleSpecies, chickenSpecies]],
      'GET /farms/10/animals/?status=all&sex=female&page_size=100': [200, paginated([])],
      'GET /farms/10/animals/?status=all&sex=female&species=1&page_size=100': [200, paginated([])],
      'POST /farms/10/animals/': [201, makeAnimal()],
      'GET /farms/10/animals/21/': [200, makeAnimal()],
      'GET /farms/10/animals/21/movements/?page_size=100': [200, paginated([makeAnimal().arrival])],
    })
    const { router } = renderRoute('/farms/10/livestock/animals/new')

    await user.click(await screen.findByRole('button', { name: 'Register animal' }))
    expect(screen.getAllByText('This field is required.')).toHaveLength(2)

    await waitFor(() =>
      expect(within(screen.getByLabelText('Species')).getAllByRole('option')).toHaveLength(3),
    )
    await user.selectOptions(screen.getByLabelText('Species'), '1')
    await user.type(screen.getByLabelText('Tag or number'), '015')
    await user.type(screen.getByLabelText(/^Name/), 'Gatare')
    await user.click(screen.getByLabelText('Female'))
    await user.click(screen.getByLabelText('Bought'))
    await user.clear(screen.getByLabelText('Arrived on'))
    await user.type(screen.getByLabelText('Arrived on'), '2026-09-01')
    await user.type(screen.getByLabelText(/^Purchase price/), '450,000')
    await user.click(screen.getByRole('button', { name: 'Register animal' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/farms/10/livestock/animals/21'),
    )
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      species: 1,
      tag: '015',
      name: 'Gatare',
      sex: 'female',
      origin: 'purchase',
      arrived_on: '2026-09-01',
      price_rwf: '450000',
      mother: null,
    })
  })
})

describe('animal departures', () => {
  const detailRoutes = (role: 'owner' | 'worker'): Routes => ({
    ...farmRoutes(role),
    'GET /farms/10/animals/21/': [
      200,
      makeAnimal(
        role === 'worker' ? { arrival: { ...makeAnimal().arrival!, price_rwf: undefined } } : {},
      ),
    ],
    'GET /farms/10/animals/21/movements/?page_size=100': [200, paginated([makeAnimal().arrival])],
  })

  it('records a sale with a price', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...detailRoutes('owner'),
      'POST /farms/10/animals/21/movements/': (body) => [201, { id: 32, ...(body as object) }],
    })
    renderRoute('/farms/10/livestock/animals/21')

    const form = await screen.findByRole('form', { name: 'Record a departure' })
    expect(screen.getByText('Bought for RWF 450,000.')).toBeInTheDocument()
    await user.selectOptions(within(form).getByLabelText('What happened'), 'sale')
    await user.type(within(form).getByLabelText(/^Sale price/), '600000')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      movement_type: 'sale',
      price_rwf: '600000',
    })
  })

  it('lets workers record a death only, without a price', async () => {
    mockApi(detailRoutes('worker'))
    renderRoute('/farms/10/livestock/animals/21')

    const form = await screen.findByRole('form', { name: 'Record a departure' })
    const options = within(within(form).getByLabelText('What happened')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Choose…', 'Died'])
    expect(screen.queryByText(/Bought for/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()
  })
})

describe('batches', () => {
  it('starts a batch with its first arrival', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/species/': [200, [cattleSpecies, chickenSpecies]],
      'POST /farms/10/batches/': [201, makeBatch()],
      'GET /farms/10/batches/41/': [200, makeBatch()],
      'GET /farms/10/batches/41/movements/?page_size=100': [200, paginated([])],
    })
    const { router } = renderRoute('/farms/10/livestock/batches/new')

    await waitFor(() =>
      expect(within(screen.getByLabelText('Species')).getAllByRole('option')).toHaveLength(3),
    )
    await user.selectOptions(screen.getByLabelText('Species'), '5')
    await user.type(screen.getByLabelText('Batch name'), 'Layers house 1')
    await user.type(screen.getByLabelText('Number of animals'), '200')
    await user.type(screen.getByLabelText(/^Purchase price/), '300000')
    await user.click(screen.getByRole('button', { name: 'Start batch' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/farms/10/livestock/batches/41'),
    )
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      species: 5,
      name: 'Layers house 1',
      origin: 'purchase',
      initial_count: 200,
      price_rwf: '300000',
    })
  })

  it('records a correction and shows the server error when the count would go negative', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/batches/41/': [200, makeBatch({ current_count: 10 })],
      'GET /farms/10/batches/41/movements/?page_size=100': [200, paginated([])],
      'POST /farms/10/batches/41/movements/': [
        400,
        { count: ['This would leave the batch with fewer than 0 animals (it has 10).'] },
      ],
    })
    renderRoute('/farms/10/livestock/batches/41')

    expect(await screen.findByText('10')).toBeInTheDocument()
    const form = screen.getByRole('form', { name: 'Record a change' })
    await user.selectOptions(within(form).getByLabelText('What happened'), 'correction')
    await user.clear(within(form).getByLabelText('How many'))
    await user.type(within(form).getByLabelText('How many'), '12')
    await user.click(within(form).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText(/fewer than 0 animals/)).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      movement_type: 'correction',
      count: 12,
      direction: 'decrease',
    })
  })
})

describe('livestock in finance', () => {
  it('links a livestock entry back to its animal', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-21T10:00:00Z') })
    try {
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
              kind: 'expense',
              category: 'livestock_purchase',
              source: 'livestock',
              origin: { kind: 'animal', id: 21, label: 'Cattle #015' },
            }),
          ]),
        ],
      })
      renderRoute('/farms/10/finance')
      const link = await screen.findByRole('link', { name: 'From livestock' })
      expect(link).toHaveAttribute('href', '/farms/10/livestock/animals/21')
      expect(screen.getByText('Animal purchase')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
