import { useSyncExternalStore } from 'react'

/** Counts pages whose code is being downloaded, for the progress line at the top. */
let loading = 0
const listeners = new Set<() => void>()

function change(by: number) {
  loading += by
  // React asks for a page while it renders, and components may not update during a render.
  queueMicrotask(() => listeners.forEach((listener) => listener()))
}

export async function trackPageLoad<T>(load: () => Promise<T>): Promise<T> {
  change(1)
  try {
    return await load()
  } finally {
    change(-1)
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePageLoading = () => useSyncExternalStore(subscribe, () => loading > 0)
