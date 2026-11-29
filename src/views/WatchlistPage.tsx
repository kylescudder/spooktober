import { getRouteApi } from '@tanstack/react-router'
import { lazy, Suspense, useEffect } from 'react'
import { FilmList } from '../film-list'
import { AuthSetupMessage } from '../components/auth-message'
import { clearPendingSignIn } from '../lib/pending-sign-in'

const routeApi = getRouteApi('/')

// Loaded only for signed-in viewers, so public pages never download the
// Better Auth UI.
const BetterAuthUserMenu = lazy(() =>
  import('../components/better-auth-user-menu').then(
    ({ BetterAuthUserMenu }) => ({ default: BetterAuthUserMenu })
  )
)

export function WatchlistPage() {
  const { configured, films, year } = routeApi.useLoaderData()
  const navigate = routeApi.useNavigate()
  useEffect(() => {
    // The server only renders the list for a signed-in, invited viewer.
    if (configured) clearPendingSignIn()
  }, [configured])
  return configured ? (
    <FilmList
      key={year}
      year={year}
      initialFilms={films}
      account={
        <Suspense
          fallback={<span className='bg-muted block size-8 rounded-full' />}
        >
          <BetterAuthUserMenu />
        </Suspense>
      }
      onYearChange={(year) => {
        void navigate({ search: { year } })
      }}
    />
  ) : (
    <AuthSetupMessage />
  )
}
