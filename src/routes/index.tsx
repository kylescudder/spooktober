import { createFileRoute } from '@tanstack/react-router'
import { loadWatchlistPage } from '../lib/page-data'
import { watchlistSearch } from '../lib/years'
import { WatchlistPage } from '../views/WatchlistPage'

export const Route = createFileRoute('/')({
  validateSearch: watchlistSearch,
  loaderDeps: ({ search }) => ({ year: search.year }),
  loader: ({ deps }) => loadWatchlistPage({ data: deps }),
  component: WatchlistPage
})
