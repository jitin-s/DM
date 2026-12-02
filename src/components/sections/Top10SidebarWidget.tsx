import React, { useState, memo } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Star, Captions, Mic } from 'lucide-react';
import { AnimeItem } from '../../types/anime';
import { usePreferences } from '../../context/PreferencesContext';
import { useNavigationLoading } from '../../context/NavigationLoadingContext';
import { api } from '../../services/api';

type Top10Tab = 'trending' | 'airing' | 'movies' | 'completed' | 'upcoming';

interface Top10SidebarWidgetProps {
  trending: AnimeItem[];
  airing: AnimeItem[];
  movies: AnimeItem[];
  completed: AnimeItem[];
  upcoming: AnimeItem[];
}

const TABS: Array<{ id: Top10Tab; label: string }> = [
  { id: 'trending', label: 'Trending' },
  { id: 'airing', label: 'Airing' },
  { id: 'movies', label: 'Movies' },
  { id: 'completed', label: 'Done' },
  { id: 'upcoming', label: 'Soon' },
];

const Top10SidebarWidgetComponent: React.FC<Top10SidebarWidgetProps> = ({
  trending,
  airing,
  movies,
  completed,
  upcoming,
}) => {
  const [activeTab, setActiveTab] = useState<Top10Tab>('trending');
  const { getDisplayTitle } = usePreferences();
  const { triggerLoading } = useNavigationLoading();

  const sourceMap: Record<Top10Tab, AnimeItem[]> = {
    trending,
    airing,
    movies,
    completed,
    upcoming,
  };

  const list = (sourceMap[activeTab] || []).slice(0, 10);

  return (
    <div className="bg-[#111118] border border-white/[0.07] rounded-2xl p-4 shadow-lg shadow-black/30">
      {/* Header + Segmented Pill Tabs */}
      <div className="flex flex-col gap-2.5 pb-3 mb-3 border-b border-white/[0.07]">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-white font-heading flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#F01428]" />
            <span>Top 10</span>
          </h3>
          <Link to="/filter?sort=rating" className="text-[11px] font-bold text-[#F01428] hover:underline">
            Full Chart →
          </Link>
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#0B0B10] border border-white/[0.06]">
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#F01428] text-white shadow-sm shadow-[#F01428]/40'
                  : 'text-[#8E8EA4] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 10 Compact Ranked Rows */}
      <div className="space-y-2.5">
        {list.length === 0
          ? Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-2.5 animate-pulse">
                <div className="w-6 h-5 bg-white/10 rounded" />
                <div className="w-10 h-14 bg-[#1B1B26] rounded-md shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 bg-white/10 rounded w-4/5" />
                  <div className="h-2.5 bg-white/5 rounded w-1/2" />
                </div>
              </div>
            ))
          : list.map((anime, idx) => {
              const rank = idx + 1;
              const title = getDisplayTitle(anime.title);
              const epCount = anime.latestEpisode || anime.episodes;

              return (
                <Link
                  key={anime.id}
                  to={`/anime/${anime.id}`}
                  onMouseEnter={() => api.prefetchAnimeDetails(anime.id)}
                  onClick={() => triggerLoading(`Opening ${title}...`, 'Loading DevilMotion archives...')}
                  className="flex items-center gap-2.5 p-1.5 -mx-1.5 rounded-xl hover:bg-white/[0.04] transition-colors group"
                >
                  {/* Rank Indicator */}
                  <div className="w-6 shrink-0 text-center">
                    <span
                      className={`text-sm font-black font-display ${
                        rank <= 3
                          ? 'text-white pb-0.5 border-b-2 border-[#F01428]'
                          : 'text-[#6E6E85] group-hover:text-white'
                      }`}
                    >
                      {String(rank).padStart(2, '0')}
                    </span>
                  </div>

                  {/* Poster */}
                  <img
                    src={anime.coverImage?.medium || anime.coverImage?.large || '/logo_cropped.png'}
                    alt={title}
                    loading="lazy"
                    decoding="async"
                    onError={e => {
                      const t = e.currentTarget;
                      if (!t.src.endsWith('/logo_cropped.png')) t.src = '/logo_cropped.png';
                    }}
                    className="w-10 h-14 rounded-md object-cover shrink-0 bg-[#181822] border border-white/10 group-hover:border-[#F01428]/60 transition-colors"
                  />

                  {/* Title & Meta */}
                  <div className="min-w-0 flex-1">
                    <h4
                      className="text-xs font-semibold text-[#F4F4F7] group-hover:text-[#F01428] transition-colors truncate"
                      title={title}
                    >
                      {title}
                    </h4>
                    <div className="flex items-center gap-1.5 mt-1 text-[10px] flex-wrap">
                      {anime.subAvailable && (
                        <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-emerald-500/80 text-black font-bold">
                          <Captions className="w-2.5 h-2.5" />
                          {epCount > 0 ? epCount : 'SUB'}
                        </span>
                      )}
                      {anime.dubAvailable && (
                        <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-sky-400/85 text-black font-bold">
                          <Mic className="w-2.5 h-2.5" />
                          DUB
                        </span>
                      )}
                      <span className="text-[#8E8EA4]">{anime.format || 'TV'}</span>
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
  );
};

export const Top10SidebarWidget = memo(Top10SidebarWidgetComponent);
