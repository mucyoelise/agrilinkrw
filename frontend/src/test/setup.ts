import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

import i18n from '@/i18n'

// Pages load lazily; the default of one second is too short on a busy machine.
configure({ asyncUtilTimeout: 4000 })

beforeEach(() => {
  document.cookie = 'csrftoken=test-csrf-token'
  window.localStorage.clear()
  window.sessionStorage.clear()
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await i18n.changeLanguage('en')
})
