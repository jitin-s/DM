import React, { useRef, memo } from 'react';
import { Link } from 'react-router-dom';
import { Flame, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { AnimeItem } from '../../types/anime';
import { usePreferences } from '../../context/PreferencesContext';
import { useNavigationLoading } from '../../context/NavigationLoadingContext';
import { api } from '../../services/api';

interface TrendingSectionProps {
  items: AnimeItem[];
  loading?: boolean;
}

const TrendingSectionComponent: React.FC<TrendingSectionProps> = ({ items, loading = false }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { getDisplayTitle } = usePreferences();
  const { triggerLoading } = useNavigationLoading();

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const { scrollLeft, clientWidth } = scrollRef.current;
      const scrollAmount = clientWidth * 0.78;
      scrollRef.current.scrollTo({
        left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  const displayItems = (items || []).slice(0, 12);

  return (
    <section className="py-6 sm:py-8 relative">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex items-center justify-between mb-4 sm:mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-1.5 h-6 bg-[#F01428] rounded-full shadow-[0_0_10px_#F01428]" />
            <h2 className="text-lg sm:text-2xl font-black text-white font-heading tracking-tight flex items-center gap-2">
              <Flame className="w-5 h-5 text-[#F01428]" /> Trending
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/filter?sort=trending"
              className="hidden sm:flex items-center gap-1 text-xs font-bold text-[#F01428] hover:text-[#ff4d61] transition-colors mr-1"
            >
              View more <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => scroll('left')}
              aria-label="Scroll trending left"
              className="p-2 rounded-lg bg-[#15151C] hover:bg-[#F01428] text-[#9E9EB2] hover:text-white border border-white/10 transition-colors cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scroll('right')}
              aria-label="Scroll trending right"
              className="p-2 rounded-lg bg-[#15151C] hover:bg-[#F01428] text-[#9E9EB2] hover:text-white border border-white/10 transition-colors cursor-pointer active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* HiAnime-inspired Numbered Trending Carousel (Rank Spine + Vertical Title + Poster) */}
        <div
          ref={scrollRef}
          className="flex gap-3 sm:gap-4 overflow-x-auto pb-3 pt-1 hide-scrollbar scroll-smooth snap-x snap-mandatory"
        >
          {loading || displayItems.length === 0
            ? Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="w-[170px] sm:w-[205px] lg:w-[220px] h-[230px] sm:h-[265px] shrink-0 snap-start rounded-xl bg-[#13131B] border border-white/5 animate-pulse"
                />
              ))
            : displayItems.map((anime, idx) => {
                const title = getDisplayTitle(anime.title, 'Trending Anime');
                const cover = anime.coverImage?.large || anime.coverImage?.extraLarge || '/logo_cropped.png';
                const rank = idx + 1;

                return (
                  <Link
                    key={anime.id}
                    to={`/anime/${anime.id}`}
                    onMouseEnter={() => api.prefetchAnimeDetails(anime.id)}
                    onClick={() =>
                      triggerLoading(`Summoning ${title}...`, 'Loading DevilMotion archives...')
                    }
                    className="group flex items-stretch w-[170px] sm:w-[205px] lg:w-[222px] shrink-0 snap-start rounded-xl overflow-hidden bg-[#12121A] border border-white/[0.06] hover:border-[#F01428]/70 transition-all duration-200 hover:-translate-y-1 shadow-md shadow-black/40"
                  >
                    {/* Left Rank + Vertical Title Spine */}
                    <div className="w-9 sm:w-10 shrink-0 bg-[#0D0D13] flex flex-col items-center justify-between py-3 px-1 border-r border-white/[0.06]">
                      <span
                        className={`text-base sm:text-lg font-black font-display ${
                          rank <= 3 ? 'text-[#F01428]' : 'text-[#9E9EB2] group-hover:text-white'
                        }`}
                      >
                        {String(rank).padStart(2, '0')}
                      </span>

                      <span
                        className="text-[11px] font-semibold text-[#C8C8D8] group-hover:text-white truncate max-h-[165px] sm:max-h-[195px] tracking-wide"
                        style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                        title={title}
                      >
                        {title}
                      </span>
                    </div>

                    {/* Right Portrait Poster */}
                    <div className="relative flex-1 aspect-[2/3] overflow-hidden bg-[#181822]">
                      <img
                        src={cover}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        onError={e => {
                          const target = e.currentTarget;
                          if (!target.src.endsWith('/logo_cropped.png')) target.src = '/logo_cropped.png';
                        }}
                        className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                    </div>
                  </Link>
                );
              })}
        </div>
      </div>
    </section>
  );
};

export const TrendingSection = memo(TrendingSectionComponent);
