import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Play,
  Info,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Star,
  Flame,
  Calendar,
  Tv,
  Captions,
  Mic,
} from 'lucide-react';
import { AnimeItem } from '../../types/anime';
import { useWatchlist } from '../../context/WatchlistContext';
import { usePreferences } from '../../context/PreferencesContext';
import { api } from '../../services/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { HeroSkeleton } from '../ui/Skeleton';
import { AnimeEmberParticles } from '../common/AnimeEmberParticles';

interface HeroCarouselProps {
  items: AnimeItem[];
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ items }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoPlay, setIsAutoPlay] = useState(true);
  const touchStartX = useRef<number | null>(null);
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const { getDisplayTitle } = usePreferences();
  const navigate = useNavigate();

  // Auto-advance carousel
  useEffect(() => {
    if (!isAutoPlay || items.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % items.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [isAutoPlay, items.length]);

  if (!items || items.length === 0) return <HeroSkeleton />;

  const safeIndex = currentIndex % items.length;
  const current = items[safeIndex];
  const inWatchlist = isInWatchlist(current.id);
  const displayTitle = getDisplayTitle(current.title, 'Featured Anime');
  const epCount = current.latestEpisode || current.episodes;

  const handlePrev = () => {
    setIsAutoPlay(false);
    setCurrentIndex(prev => (prev - 1 + items.length) % items.length);
  };

  const handleNext = () => {
    setIsAutoPlay(false);
    setCurrentIndex(prev => (prev + 1) % items.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 45) {
      if (diff > 0) handlePrev();
      else handleNext();
    }
    touchStartX.current = null;
  };

  return (
    <section
      className="relative w-full min-h-[68vh] sm:min-h-[72vh] lg:min-h-[78vh] flex items-end pb-10 sm:pb-14 pt-24 overflow-hidden bg-[#08080A] select-none"
      onMouseEnter={() => setIsAutoPlay(false)}
      onMouseLeave={() => setIsAutoPlay(true)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Featured Anime Spotlight"
    >
      {/* Background Banner with Clean Right-Aligned Focal Art & Dark Left Vignette */}
      <div className="absolute inset-0 z-0 bg-[#0C0C12]">
        <img
          key={current.id}
          src={current.bannerImage || current.coverImage?.extraLarge || current.coverImage?.large || '/logo.png'}
          alt={displayTitle}
          onError={e => {
            const target = e.target as HTMLImageElement;
            if (!target.src.endsWith('/logo.png')) target.src = '/logo.png';
          }}
          className="w-full h-full object-cover object-top transition-opacity duration-300 ease-out filter brightness-[0.72] contrast-[1.06]"
        />

        {/* Master Dark Vignette & Gradient Overlays */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#08080A] via-[#08080A]/85 to-transparent w-full lg:w-[78%] z-10" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#08080A] via-[#08080A]/85 to-transparent z-10" />
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#08080A]/90 to-transparent z-10" />
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-[#F01428]/15 rounded-full blur-3xl pointer-events-none z-10" />

        {/* Subtle Demonic Embers */}
        <AnimeEmberParticles count={6} className="opacity-50 z-15" />
      </div>

      {/* Hero Content */}
      <div className="relative z-20 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="flex items-end justify-between gap-6">
          <div className="max-w-2xl lg:max-w-3xl space-y-3 sm:space-y-4">
            {/* Spotlight & Meta Pill Row */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F01428] text-white text-xs font-bold uppercase tracking-wider shadow-lg shadow-[#F01428]/40">
                <Flame className="w-3.5 h-3.5" /> #{safeIndex + 1} Spotlight
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E0E0EC] bg-white/[0.08] px-2 py-0.5 rounded backdrop-blur-md border border-white/10">
                <Tv className="w-3 h-3 text-[#F01428]" /> {current.format || 'TV'}
              </span>
              {current.year && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B8B8CC] bg-black/50 px-2 py-0.5 rounded border border-white/10">
                  <Calendar className="w-3 h-3 text-[#9E9EB2]" /> {current.year}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 bg-black/60 px-2 py-0.5 rounded border border-white/10">
                <Star className="w-3 h-3 fill-amber-400" />
                {current.rating || 8.5}
              </span>
              {current.subAvailable && epCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  <Captions className="w-3 h-3" /> {epCount} SUB
                </span>
              )}
              {current.dubAvailable && epCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  <Mic className="w-3 h-3" /> DUB
                </span>
              )}
              {current.isUpcoming && (
                <Badge variant="red" size="xs">UPCOMING</Badge>
              )}
            </div>

            {/* Title with Japanese subtitle */}
            <div className="space-y-1">
              {(current.title?.native || current.title?.romaji) && (
                <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#FF4D61] uppercase font-display line-clamp-1">
                  {current.title?.native ? `${current.title.native} • ` : ''}
                  {current.title?.romaji !== displayTitle ? current.title?.romaji : ''}
                </p>
              )}
              <h1 className="text-2xl sm:text-4xl lg:text-5xl xl:text-6xl font-black text-white font-heading tracking-tight leading-[1.08] drop-shadow-md line-clamp-2">
                {displayTitle}
              </h1>
            </div>

            {/* Genres row */}
            {Array.isArray(current.genres) && current.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {current.genres.slice(0, 5).map(genre => (
                  <Link
                    key={genre}
                    to={`/filter?genres=${encodeURIComponent(genre)}`}
                    className="text-[11px] px-2.5 py-0.5 rounded-md bg-white/[0.08] hover:bg-[#F01428]/30 text-[#E0E0EC] hover:text-white border border-white/10 transition-colors"
                  >
                    {genre}
                  </Link>
                ))}
              </div>
            )}

            {/* Synopsis */}
            <p className="text-xs sm:text-sm md:text-base text-[#C8C8D8] line-clamp-2 sm:line-clamp-3 leading-relaxed max-w-2xl font-body">
              {(current.description || '')
                .replace(/<br\s*\/?>/gi, ' ')
                .replace(/<\/?[a-z][^>]*>/gi, '')
                .replace(/&lt;[^&]*&gt;/gi, '')
                .replace(/&nbsp;/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim()}
            </p>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              {!current.isUpcoming ? (
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />}
                  onMouseEnter={() => api.prefetchStream(current.id, 1, 'sub')}
                  onClick={() => {
                    api.primeAnimeSummary(current);
                    navigate(`/watch/${current.id}`, { state: { anime: current } });
                  }}
                  className="glow-red"
                >
                  Watch Now
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Info className="w-4 h-4 sm:w-5 sm:h-5" />}
                  onClick={() => {
                    api.primeAnimeSummary(current);
                    navigate(`/anime/${current.id}`, { state: { anime: current } });
                  }}
                  className="glow-red"
                >
                  Preview Upcoming
                </Button>
              )}

              <Link
                to={`/anime/${current.id}`}
                state={{ anime: current }}
                onMouseEnter={() => api.prefetchAnimeDetails(current.id)}
                onClick={() => api.primeAnimeSummary(current)}
              >
                <Button
                  variant="secondary"
                  size="lg"
                  icon={<Info className="w-4 h-4 sm:w-5 sm:h-5 text-[#9E9EB2]" />}
                >
                  View Details
                </Button>
              </Link>

              <button
                type="button"
                onClick={() => toggleWatchlist(current.id, current)}
                aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                title={inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                className={`p-3 sm:p-3.5 rounded-lg border transition-all duration-150 active:scale-95 cursor-pointer ${
                  inWatchlist
                    ? 'bg-[#F01428] text-white border-[#F01428] shadow-lg shadow-[#F01428]/40'
                    : 'bg-[#1C1C26]/90 text-[#9E9EB2] hover:text-white border-white/10 hover:border-white/25'
                }`}
              >
                {inWatchlist ? (
                  <BookmarkCheck className="w-5 h-5 fill-white" />
                ) : (
                  <Bookmark className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Stacked Desktop Slide Arrow Controls on Right Edge (HiAnime-style) */}
          <div className="hidden sm:flex flex-col gap-2 shrink-0 pb-2">
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next Spotlight"
              className="w-10 h-10 rounded-xl bg-[#15151E]/90 hover:bg-[#F01428] text-white/85 hover:text-white border border-white/15 backdrop-blur-md flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous Spotlight"
              className="w-10 h-10 rounded-xl bg-[#15151E]/90 hover:bg-[#F01428] text-white/85 hover:text-white border border-white/15 backdrop-blur-md flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Slide Indicators + Mobile Arrows */}
        <div className="flex items-center justify-between pt-6 sm:pt-8">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setIsAutoPlay(false);
                  setCurrentIndex(idx);
                }}
                aria-label={`Go to spotlight ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                  idx === safeIndex
                    ? 'w-8 sm:w-10 bg-[#F01428] shadow-[0_0_8px_#F01428]'
                    : 'w-2.5 sm:w-3.5 bg-white/25 hover:bg-white/50'
                }`}
                title={getDisplayTitle(item.title)}
              />
            ))}
          </div>

          <div className="flex sm:hidden items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous Slide"
              className="p-2 rounded-lg bg-black/60 text-white border border-white/10"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next Slide"
              className="p-2 rounded-lg bg-black/60 text-white border border-white/10"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
