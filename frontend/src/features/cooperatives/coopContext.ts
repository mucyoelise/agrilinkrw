import { useOutletContext } from 'react-router'

/** The cooperative the portal currently shows; the API checks access on every request. */
export const useCoopId = () => useOutletContext<{ id: number }>().id
