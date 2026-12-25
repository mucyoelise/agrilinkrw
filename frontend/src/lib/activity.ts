import { getSessionStored, getStored, setSessionStored, setStored } from './storage'

const LAST_ACTIVE = 'agrilink.lastActive'
const IDLE_SIGN_OUT = 'agrilink.idleSignOut'

// Opening the app counts as activity.
let lastActive = Date.now()

/** Remember that the user did something, for every open tab. */
export function markActive(): void {
  const now = Date.now()
  // Mouse movement fires many times a second.
  if (now >= lastActive && now - lastActive < 1000) return
  lastActive = now
  setStored(LAST_ACTIVE, String(lastActive))
}

/** Time since the user last did something in any tab. */
export function idleMs(): number {
  const now = Date.now()
  const shared = Number(getStored(LAST_ACTIVE))
  // Ignore a time in the future (the computer's clock was changed).
  const latest = shared > lastActive && shared <= now ? shared : lastActive
  return Math.max(0, now - latest)
}

/** Whether this tab's last session ended through inactivity, to explain it on the sign-in page. */
export const wasIdleSignOut = () => getSessionStored(IDLE_SIGN_OUT) === '1'
export const rememberIdleSignOut = (idle: boolean) =>
  setSessionStored(IDLE_SIGN_OUT, idle ? '1' : null)
