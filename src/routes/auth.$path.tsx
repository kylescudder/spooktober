import { createFileRoute } from '@tanstack/react-router'
import { loadPage } from '../lib/page-data'
import { AuthPage } from '../views/AuthPage'

// Better Auth sign-in, email code, magic link, password reset and sign-out.
export const Route = createFileRoute('/auth/$path')({
  loader: () => loadPage({ data: 'auth' }),
  component: AuthPage
})
