import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Layers, Loader2, SlidersHorizontal, Home } from 'lucide-react';
import { ALL_ANIME_GENRES } from '../constants/animeConstants';
import { api } from '../services/api';
import { AnimeItem } from '../types/anime';
import { AnimeCard } from '../components/cards/AnimeCard';
import { CardSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { AdsterraNativeBanner, AdsterraSmartlinkButton } from '../components/ads/adsterra';

export const GenresPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentGenreParam = searchParams.get('genre') || 'Action';

  const [selectedGenre, setSelectedGenre] = useState(currentGenreParam);
  const [selectedSort, setSelectedSort] = useState<'popular' | 'rating' | 'newest'>('popular');
  const [items, setItems] = useState<AnimeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [totalCount, setTotalCount] = useState(0);

  // Client-side cache for genre results: key -> { items, total, hasNextPage, page }
  const cacheRef = useRef<Map<string, { items: AnimeItem[]; total: number; hasNextPage: boolean; page: number }>>(
    new Map()
  );

  useEffect(() => {
    const g = searchParams.get('genre');
    if (g && g !== selectedGenre) {
      setSelectedGenre(g);
    }
  }, [searchParams]);

  useEffect(() => {
    const cacheKey = `${selectedGenre.toLowerCase()}:${selectedSort}`;
    const cached = cacheRef.current.get(cacheKey);

    if (cached) {
      setItems(cached.items);
      setTotalCount(cached.total);
      setHasNextPage(cached.hasNextPage);
      setPage(cached.page);
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);
    setPage(1);

    api
      .getByGenre(selectedGenre, 1, 24, selectedSort)
      .then(res => {
        if (!active) return;
        const freshItems = res.items || [];
        const freshTotal = res.total || freshItems.length;
        const freshHasNext = Boolean(res.hasNextPage);

        setItems(freshItems);
        setTotalCount(freshTotal);
        setHasNextPage(freshHasNext);
        setPage(1);

        cacheRef.current.set(cacheKey, {
          items: freshItems,
          total: freshTotal,
          hasNextPage: freshHasNext,
          page: 1,
        });
      })
      .catch(err => {
        if (!active) return;
        console.error(`Failed to fetch anime for genre ${selectedGenre}:`, err);
        setItems([]);
        setHasNextPage(false);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedGenre, selectedSort]);

  const handleSelectGenre = (genreName: string) => {
    if (genreName === selectedGenre) return;
    setSelectedGenre(genreName);
    setSearchParams({ genre: genreName });
  };

  const handleLoadMore = () => {
    if (isLoadingMore || !hasNextPage) return;
    setIsLoadingMore(true);
    const nextPage = page + 1;
    const cacheKey = `${selectedGenre.toLowerCase()}:${selectedSort}`;

    api
      .getByGenre(selectedGenre, nextPage, 24, selectedSort)
      .then(res => {
        if (res.items && res.items.length > 0) {
          setItems(prev => {
            const existingIds = new Set(prev.map(p => p.id));
            const freshItems = res.items.filter(item => !existingIds.has(item.id));
            const combined = [...prev, ...freshItems];

            cacheRef.current.set(cacheKey, {
              items: combined,
              total: res.total || totalCount,
              hasNextPage: Boolean(res.hasNextPage),
              page: nextPage,
            });

            return combined;
          });
          setPage(nextPage);
          setHasNextPage(Boolean(res.hasNextPage));
        } else {
          setHasNextPage(false);
        }
      })
      .catch(err => {
        console.error('Failed to load more anime for genre:', err);
      })
      .finally(() => {
        setIsLoadingMore(false);
      });
  };

  return (
    <div className="pt-20 sm:pt-24 pb-16 min-h-screen">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#9E9EB2] mb-4">
          <Link to="/" className="hover:text-white inline-flex items-center gap-1 transition-colors">
            <Home className="w-3.5 h-3.5 text-[#F01428]" /> Home
          </Link>
          <span>•</span>
          <span className="text-white font-semibold">Genres</span>
          <span>•</span>
          <span className="text-[#FF4D61] font-semibold">{selectedGenre}</span>
        </nav>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pb-5 border-b border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F01428] mb-1 font-display">
              <Layers className="w-3.5 h-3.5" /> Complete Genre Index
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-white font-heading">
              Explore by Genre
            </h1>
            <p className="text-xs sm:text-sm text-[#9E9EB2] mt-1">
              Select any genre or theme below, or combine multiple genres in the Advanced Filter.
            </p>
          </div>
          <Link
            to={`/filter?genres=${encodeURIComponent(selectedGenre)}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1A1A25] hover:bg-[#F01428] text-xs font-bold text-white border border-white/10 transition-colors shrink-0 self-start md:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Multi-Genre Filter
          </Link>
        </div>

        {/* Complete Color-Coded Genre Pills Selector */}
        <div className="flex flex-wrap gap-2 mb-8">
          {ALL_ANIME_GENRES.map(g => {
            const isSelected = g.name.toLowerCase() === selectedGenre.toLowerCase();
            return (
              <button
                key={g.name}
                type="button"
                onClick={() => handleSelectGenre(g.name)}
                className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-all duration-150 cursor-pointer active:scale-95 ${
                  isSelected
                    ? 'bg-[#F01428] text-white border-[#F01428] shadow-md shadow-[#F01428]/35'
                    : 'bg-[#12121A] border-white/[0.08] hover:border-white/25 hover:bg-[#191924]'
                }`}
                style={isSelected ? undefined : { color: g.color }}
              >
                {g.name}
              </button>
            );
          })}
        </div>

        {/* Adsterra Top/Middle Placements for Genres Page */}
        <div className="mb-8 space-y-4">
          <AdsterraSmartlinkButton
            variant="banner"
            label={`⚡ Stream ${selectedGenre} Anime in Ultra HD 4K without Buffer — Connect to VIP Node`}
          />
          <AdsterraNativeBanner title={`Sponsored ${selectedGenre} Picks`} />
        </div>

        {/* Results Bar for Selected Genre with Sort and Counter */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-5 bg-[#F01428] rounded-full" />
            <h2 className="text-xl font-bold text-white font-heading">
              {selectedGenre} Anime
            </h2>
            <span className="text-xs text-[#9E9EB2] bg-white/[0.05] px-2.5 py-1 rounded-lg border border-white/5 ml-2">
              Showing {items.length} of {totalCount} titles
            </span>
          </div>

          {/* Sort Controls */}
          <div className="flex items-center gap-1 bg-[#15151C] p-1 rounded-xl border border-white/10 text-xs self-start sm:self-auto">
            <button
              onClick={() => setSelectedSort('popular')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                selectedSort === 'popular' ? 'bg-[#F01428] text-white' : 'text-[#9E9EB2] hover:text-white'
              }`}
            >
              Most Popular
            </button>
            <button
              onClick={() => setSelectedSort('rating')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                selectedSort === 'rating' ? 'bg-[#F01428] text-white' : 'text-[#9E9EB2] hover:text-white'
              }`}
            >
              Top Rated
            </button>
            <button
              onClick={() => setSelectedSort('newest')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                selectedSort === 'newest' ? 'bg-[#F01428] text-white' : 'text-[#9E9EB2] hover:text-white'
              }`}
            >
              Latest
            </button>
          </div>
        </div>

        {/* Results Grid */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
            {Array.from({ length: 12 }).map((_, idx) => (
              <CardSkeleton key={idx} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon="film"
            title={`No ${selectedGenre} Anime Found`}
            description="We are regularly updating our catalog with more titles in this genre."
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
            {items.map(anime => (
              <AnimeCard key={anime.id} anime={anime} />
            ))}
          </div>
        )}

        {/* Load More Button */}
        {hasNextPage ? (
          <div className="mt-12 text-center">
            <Button
              variant="secondary"
              size="lg"
              disabled={isLoadingMore}
              onClick={handleLoadMore}
              className="min-w-[200px]"
            >
              {isLoadingMore ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#F01428]" />
                  Loading Titles...
                </span>
              ) : (
                `Load More ${selectedGenre} Anime`
              )}
            </Button>
          </div>
        ) : items.length > 0 ? (
          <div className="mt-12 text-center text-xs text-[#9E9EB2]">
            You have reached the end of {selectedGenre} anime ({items.length} titles loaded)
          </div>
        ) : null}
      </div>
    </div>
  );
};
