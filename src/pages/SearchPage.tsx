import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, Flame, Home, Loader2, SlidersHorizontal } from 'lucide-react';
import { api } from '../services/api';
import { AnimeItem } from '../types/anime';
import { AnimeCard } from '../components/cards/AnimeCard';
import { CardSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { AdsterraNativeBanner, AdsterraSmartlinkButton } from '../components/ads/adsterra';

const POPULAR_SEARCH_TAGS = [
  'Solo Leveling',
  'Jujutsu Kaisen',
  'Demon Slayer',
  'Chainsaw Man',
  'Frieren',
  'Attack on Titan',
  'Bleach',
  'One Piece',
];

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<AnimeItem[]>([]);
  const [popularRecs, setPopularRecs] = useState<AnimeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);

  // Load recommendations when search page opens
  useEffect(() => {
    api.getPopular(1, 12).then(items => {
      setPopularRecs(items || []);
    });
  }, []);

  // Execute real search on query param change
  useEffect(() => {
    const q = searchParams.get('q') || '';
    setQuery(q);
    setPage(1);

    if (!q.trim()) {
      setResults([]);
      setHasNextPage(false);
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);
    const timer = setTimeout(() => {
      api
        .searchAnime({ q: q.trim(), page: 1, perPage: 24 })
        .then(res => {
          if (!active) return;
          setResults(res.items || []);
          setHasNextPage(Boolean(res.hasNextPage));
        })
        .catch(err => {
          if (!active) return;
          console.error('Search error:', err);
          setResults([]);
          setHasNextPage(false);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchParams]);

  const handleLoadMore = () => {
    const activeQ = searchParams.get('q') || '';
    if (!activeQ.trim() || isLoadingMore || !hasNextPage) return;
    setIsLoadingMore(true);
    const nextPage = page + 1;
    api
      .searchAnime({ q: activeQ.trim(), page: nextPage, perPage: 24 })
      .then(res => {
        if (res.items && res.items.length > 0) {
          setResults(prev => {
            const seen = new Set(prev.map(i => i.id));
            return [...prev, ...res.items.filter(i => !seen.has(i.id))];
          });
          setPage(nextPage);
          setHasNextPage(Boolean(res.hasNextPage));
        } else {
          setHasNextPage(false);
        }
      })
      .finally(() => setIsLoadingMore(false));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      setSearchParams({ q: query.trim() });
    } else {
      setSearchParams({});
    }
  };

  const handleSelectTag = (tag: string) => {
    setQuery(tag);
    setSearchParams({ q: tag });
  };

  const handleClear = () => {
    setQuery('');
    setSearchParams({});
    setResults([]);
  };

  const activeQuery = searchParams.get('q') || '';

  return (
    <div className="pt-20 sm:pt-24 pb-16 min-h-screen">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <nav className="flex items-center justify-between gap-2 text-xs text-[#9E9EB2] mb-5">
          <div className="flex items-center gap-2">
            <Link to="/" className="hover:text-white inline-flex items-center gap-1 transition-colors">
              <Home className="w-3.5 h-3.5 text-[#F01428]" /> Home
            </Link>
            <span>•</span>
            <span className="text-white font-semibold">Search</span>
          </div>
          <Link
            to={`/filter${activeQuery ? `?q=${encodeURIComponent(activeQuery)}` : ''}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1A25] hover:bg-[#F01428] text-white font-bold border border-white/10 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Open Advanced Filter
          </Link>
        </nav>
        {/* Search Input Box */}
        <div className="max-w-3xl mx-auto mb-10">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-5 h-5 text-[#F01428] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by anime title, character, studio, or genre..."
              className="w-full pl-12 pr-12 py-4 bg-[#121218] border border-white/10 rounded-2xl text-base text-white placeholder-[#646478] focus:outline-none focus:border-[#F01428] shadow-2xl shadow-black/60 transition-all"
            />
            {query && (
              <button
                type="button"
                onClick={handleClear}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-[#9E9EB2] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </form>

          {/* Popular Tag Pills */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#646478] flex items-center gap-1 font-semibold">
              <Flame className="w-3.5 h-3.5 text-[#F01428]" /> Trending Searches:
            </span>
            {POPULAR_SEARCH_TAGS.map(tag => (
              <button
                key={tag}
                onClick={() => handleSelectTag(tag)}
                className="text-xs px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[#9E9EB2] hover:text-white transition-colors border border-white/5 cursor-pointer"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Adsterra Top Search Placement */}
        <div className="mb-8 space-y-4">
          <AdsterraSmartlinkButton
            variant="banner"
            label="⚡ Looking for Uncensored 4K Anime Streams? Connect to VIP Node"
          />
          <AdsterraNativeBanner title="Sponsored Realm Recommendations" />
        </div>

        {/* Results Header */}
        {activeQuery.trim() && (
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-5 bg-[#F01428] rounded-full" />
              <h2 className="text-xl font-bold text-white font-heading">
                Results for "{activeQuery}" ({results.length})
              </h2>
            </div>
          </div>
        )}

        {/* Results Grid or Skeletons or Empty State */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
            {Array.from({ length: 12 }).map((_, idx) => (
              <CardSkeleton key={idx} />
            ))}
          </div>
        ) : activeQuery.trim() && results.length === 0 ? (
          <EmptyState
            icon="search"
            title="No Matching Anime Found"
            description={`We couldn't find any titles matching "${activeQuery}". Check your spelling or try searching for another series or genre.`}
            actionText="Browse Anime Library"
            actionLink="/anime"
          />
        ) : activeQuery.trim() && results.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
              {results.map(anime => (
                <AnimeCard key={anime.id} anime={anime} />
              ))}
            </div>
            {hasNextPage && (
              <div className="mt-10 text-center">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={isLoadingMore}
                  onClick={handleLoadMore}
                  className="min-w-[200px]"
                >
                  {isLoadingMore ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#F01428]" /> Loading More...
                    </span>
                  ) : (
                    'Load More Results'
                  )}
                </Button>
              </div>
            )}
          </>
        ) : null}

        {/* If no query yet, show Recommended Spotlight from real API */}
        {!activeQuery.trim() && (
          <div className="space-y-6">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-5 bg-[#F01428] rounded-full" />
              <h3 className="text-lg font-bold text-white font-heading">
                Popular Recommendations to Explore
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
              {popularRecs.length === 0
                ? Array.from({ length: 6 }).map((_, idx) => <CardSkeleton key={idx} />)
                : popularRecs.map(anime => <AnimeCard key={anime.id} anime={anime} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
