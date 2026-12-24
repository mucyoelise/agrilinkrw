import { Navigate, useParams, useSearchParams } from 'react-router'

/** Links in earlier emails and bookmarks still point to /market/inquiries. */
export function OldInquiryRedirect() {
  const { inquiryId } = useParams()
  const [params] = useSearchParams()
  const show = params.get('role') === 'selling' ? '?show=selling' : ''
  return <Navigate to={inquiryId ? `/messages/${inquiryId}` : `/messages${show}`} replace />
}
