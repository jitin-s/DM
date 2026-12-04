import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { WatchlistProvider } from './context/WatchlistContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { AuthProvider } from './context/AuthContext';
import { NavigationLoadingProvider } from './context/NavigationLoadingContext';
import { Layout } from './components/layout/Layout';
import { ScrollToTop } from './components/common/ScrollToTop';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { EmptyState } from './components/ui/EmptyState';
import {
  AnimeDetailsSkeleton,
  WatchPageSkeleton,
  CatalogPageSkeleton,
} from './components/ui/Skeleton';
import { api } from './services/api';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';

// Route-based Lazy Loading for Maximum Initial Page Load Speed
const HomePage = lazy(() => import('./pages/HomePage').then(m => ({ default: m.HomePage })));
const AnimeCatalogPage = lazy(() => import('./pages/AnimeCatalogPage').then(m => ({ default: m.AnimeCatalogPage })));
const AnimeDetailsPage = lazy(() => import('./pages/AnimeDetailsPage').then(m => ({ default: m.AnimeDetailsPage })));
const WatchPage = lazy(() => import('./pages/WatchPage').then(m => ({ default: m.WatchPage })));
const MoviesPage = lazy(() => import('./pages/MoviesPage').then(m => ({ default: m.MoviesPage })));
const GenresPage = lazy(() => import('./pages/GenresPage').then(m => ({ default: m.GenresPage })));
const SchedulePage = lazy(() => import('./pages/SchedulePage').then(m => ({ default: m.SchedulePage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then(m => ({ default: m.SearchPage })));
const WatchlistPage = lazy(() => import('./pages/WatchlistPage').then(m => ({ default: m.WatchlistPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then(m => ({ default: m.AdminPage })));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage').then(m => ({ default: m.AuthCallbackPage })));

const PageLoadingFallback: React.FC = () => <CatalogPageSkeleton />;

const NotFoundPage: React.FC = () => (
  <div className="pt-32 pb-20">
    <EmptyState
      icon="alert"
      title="404 — Page Lost in the Abyss"
      description="The page you are looking for does not exist or may have been banished to another dimension."
      actionText="Return to Home"
      actionLink="/"
    />
  </div>
);

export const App: React.FC = () => {
  // Preload frequently navigated route chunks cleanly on idle for instant clicks
  useEffect(() => {
    const timer = setTimeout(() => {
      api.preloadRouteChunk('details');
      api.preloadRouteChunk('watch');
      api.preloadRouteChunk('filter');
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ErrorBoundary>
      <PreferencesProvider>
        <AuthProvider>
          <WatchlistProvider>
            <BrowserRouter>
            <NavigationLoadingProvider>
              <ScrollToTop />
              <Routes>
                <Route path="/" element={<Layout />}>
                  <Route
                    index
                    element={
                      <Suspense fallback={<PageLoadingFallback />}>
                        <HomePage />
                      </Suspense>
                    }
                  />
                <Route
                  path="anime"
                  element={
                    <Suspense fallback={<PageLoadingFallback />}>
                      <AnimeCatalogPage />
                    </Suspense>
                  }
                />
                <Route
                  path="filter"
                  element={
                    <Suspense fallback={<PageLoadingFallback />}>
                      <AnimeCatalogPage />
                    </Suspense>
                  }
                />
              <Route
                path="anime/:id"
                element={
                  <Suspense fallback={<AnimeDetailsSkeleton />}>
                    <AnimeDetailsPage />
                  </Suspense>
                }
              />
              <Route
                path="watch/:id"
                element={
                  <Suspense fallback={<WatchPageSkeleton />}>
                    <WatchPage />
                  </Suspense>
                }
              />
                <Route
                  path="movies"
                  element={
                    <Suspense fallback={<PageLoadingFallback />}>
                      <MoviesPage />
                    </Suspense>
                  }
                />
                <Route path="tv" element={<Navigate to="/filter?format=TV" replace />} />
              <Route
                path="genres"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <GenresPage />
                  </Suspense>
                }
              />
              <Route
                path="schedule"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <SchedulePage />
                  </Suspense>
                }
              />
              <Route
                path="search"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <SearchPage />
                  </Suspense>
                }
              />
              <Route
                path="watchlist"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <WatchlistPage />
                  </Suspense>
                }
              />
              <Route
                path="history"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <WatchlistPage />
                  </Suspense>
                }
              />
              <Route path="login" element={<Navigate to="/" replace />} />
              <Route path="register" element={<Navigate to="/" replace />} />
              <Route path="profile" element={<Navigate to="/" replace />} />
              <Route
                path="auth/callback"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <AuthCallbackPage />
                  </Suspense>
                }
              />
              <Route
                path="admin"
                element={
                  <Suspense fallback={<PageLoadingFallback />}>
                    <AdminPage />
                  </Suspense>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
            <Analytics />
            <SpeedInsights />
            </NavigationLoadingProvider>
          </BrowserRouter>
        </WatchlistProvider>
        </AuthProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  );
};

export default App;
