import React, { memo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Star, Captions, Mic, Radio, TrendingUp, Heart, CheckCircle2 } from 'lucide-react';
import { AnimeItem } from '../../types/anime';
import { usePreferences } from '../../context/PreferencesContext';
import { useNavigationLoading } from '../../context/NavigationLoadingContext';
import { api } from '../../services/api';

interface ColumnConfig {
  title: string;
  icon: React.ReactNode;
  items: AnimeItem[];
  loading: boolean;
  viewMoreLink: string;
}

interface FeaturedColumnsSectionProps {
  airing: AnimeItem[];
  popular: AnimeItem[];
  favorite: AnimeItem[];
  completed: AnimeItem[];
  loading: {
    airing: boolean;
    popular: boolean;
    favorite: boolean;
    completed: boolean;
  };
}

const FeaturedColumnsComponent: React.FC<FeaturedColumnsSectionProps> = ({
  airing,
  popular,
  favorite,
  completed,
  loading,
}) => {
  const { getDisplayTitle } = usePreferences();
  const { triggerLoading } = useNavigationLoading();

  const columns: ColumnConfig[] = [
    {
      title: 'Top Airing',
      icon: <Radio className="w-4 h-4 text-[#F01428]" />,
      items: airing.slice(0, 5),
      loading: loading.airing,
      viewMoreLink: '/filter?status=RELEASING&sort=trending',
    },
    {
      title: 'Most Popular',
      icon: <TrendingUp className="w-4 h-4 text-[#F01428]" />,
      items: popular.slice(0, 5),
      loading: loading.popular,
      viewMoreLink: '/filter?sort=popularity',
    },
    {
      title: 'Most Favorite',
      icon: <Heart className="w-4 h-4 text-[#F01428]" />,
      items: favorite.slice(0, 5),
      loading: loading.favorite,
      viewMoreLink: '/filter?sort=favorites',
    },
    {
      title: 'Latest Completed',
      icon: <CheckCircle2 className="w-4 h-4 text-[#F01428]" />,
      items: completed.slice(0, 5),
      loading: loading.completed,
      viewMoreLink: '/filter?status=FINISHED&sort=newest',
    },
  ];

  return (
    <section className="py-6 sm:py-8">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {columns.map(col => (
            <div
              key={col.title}
              className="bg-[#111118] border border-white/[0.07] rounded-2xl p-4 flex flex-col justify-between shadow-lg shadow-black/30"
            >
              <div>
                {/* Column Heading */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.07]">
                  <h3 className="text-base font-extrabold text-white font-heading flex items-center gap-2">
                    {col.icon}
                    <span>{col.title}</span>
                  </h3>
                </div>

                {/* 5 Compact Rows */}
                <div className="space-y-3">
                  {col.loading || col.items.length === 0
                    ? Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="flex items-center gap-3 animate-pulse">
                          <div className="w-12 h-16 rounded-lg bg-[#1B1B26] shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 bg-white/10 rounded w-4/5" />
                            <div className="h-3 bg-white/5 rounded w-3/5" />
                          </div>
                        </div>
                      ))
                    : col.items.map(anime => {
                        const title = getDisplayTitle(anime.title);
                        const epCount = anime.latestEpisode || anime.episodes;
                        return (
                          <Link
                            key={anime.id}
                            to={`/anime/${anime.id}`}
                            onMouseEnter={() => api.prefetchAnimeDetails(anime.id)}
                            onClick={() =>
                              triggerLoading(`Opening ${title}...`, 'Loading DevilMotion archives...')
                            }
                            className="flex items-center gap-3 group p-1.5 -mx-1.5 rounded-xl hover:bg-white/[0.04] transition-colors"
                          >
                            <img
                              src={anime.coverImage?.medium || anime.coverImage?.large || '/logo_cropped.png'}
                              alt={title}
                              loading="lazy"
                              decoding="async"
                              onError={e => {
                                const t = e.currentTarget;
                                if (!t.src.endsWith('/logo_cropped.png')) t.src = '/logo_cropped.png';
                              }}
                              className="w-12 h-16 rounded-lg object-cover shrink-0 bg-[#181822] border border-white/10 group-hover:border-[#F01428]/60 transition-colors"
                            />
                            <div className="min-w-0 flex-1">
                              <h4
                                className="text-xs sm:text-sm font-semibold text-[#F4F4F7] group-hover:text-[#F01428] transition-colors truncate"
                                title={title}
                              >
                                {title}
                              </h4>
                              <div className="flex items-center gap-1.5 flex-wrap mt-1.5 text-[10px]">
                                {anime.subAvailable && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/80 text-black font-bold">
                                    <Captions className="w-2.5 h-2.5" />
                                    {epCount > 0 ? epCount : 'SUB'}
                                  </span>
                                )}
                                {anime.dubAvailable && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-400/85 text-black font-bold">
                                    <Mic className="w-2.5 h-2.5" />
                                    DUB
                                  </span>
                                )}
                                <span className="text-[#8E8EA4] font-semibold">• {anime.format || 'TV'}</span>
                                {anime.rating > 0 && (
                                  <span className="text-amber-400 font-bold inline-flex items-center gap-0.5 ml-auto">
                                    <Star className="w-2.5 h-2.5 fill-amber-400" />
                                    {anime.rating}
                                  </span>
                                )}
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                </div>
              </div>

              {/* View More Footer */}
              <Link
                to={col.viewMoreLink}
                className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs font-bold text-[#9E9EB2] hover:text-[#F01428] transition-colors group"
              >
                <span>View more</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export const FeaturedColumnsSection = memo(FeaturedColumnsComponent);
