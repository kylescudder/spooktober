import { createFileRoute } from '@tanstack/react-router'
import { loadPage } from '../lib/page-data'
import { AccessDeniedPage } from '../views/AccessDeniedPage'

export const Route = createFileRoute('/access-denied')({
  loader: () => loadPage({ data: 'access-denied' }),
  component: AccessDeniedPage
})
