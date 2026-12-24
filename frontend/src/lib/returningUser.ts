import { getStored, setStored } from './storage'

const KEY = 'agrilink.returning'

/** Whether someone was signed in here last time. Only decides what to show while checking. */
export const isReturningUser = () => getStored(KEY) === '1'
export const rememberReturningUser = (signedIn: boolean) => setStored(KEY, signedIn ? '1' : null)
