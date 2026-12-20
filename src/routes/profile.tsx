import { createFileRoute } from '@tanstack/react-router'
import { loadPage } from '../lib/page-data'
import { ProfilePage } from '../views/ProfilePage'

// The server sends signed-out viewers to sign-in and uninvited ones to the
// access-denied page.
export const Route = createFileRoute('/profile')({
  loader: () => loadPage({ data: 'profile' }),
  component: ProfilePage
})
