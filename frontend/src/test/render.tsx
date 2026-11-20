import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import '@/i18n'
import { routes } from '@/routes'

export function renderRoute(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return { router, ...render(<RouterProvider router={router} />) }
}
