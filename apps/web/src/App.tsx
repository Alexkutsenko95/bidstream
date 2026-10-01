import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { AuctionPage } from './pages/AuctionPage';
import { LobbyPage } from './pages/LobbyPage';
import { NotFoundPage } from './pages/NotFoundPage';

// The form pages are the only ones that validate input, so they carry the
// validation library with them instead of every visitor downloading it.
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const NewAuctionPage = lazy(() =>
  import('./pages/NewAuctionPage').then((m) => ({ default: m.NewAuctionPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    // The socket keeps data fresh; polling would only duplicate it.
    queries: { staleTime: 30_000, refetchOnWindowFocus: true },
  },
});

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <LobbyPage /> },
      { path: 'auctions/new', element: <NewAuctionPage /> },
      { path: 'auctions/:id', element: <AuctionPage /> },
      { path: 'login', element: <AuthPage mode="login" /> },
      { path: 'register', element: <AuthPage mode="register" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
