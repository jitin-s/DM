import React, { useState, memo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Bookmark, BookmarkCheck, Star, Captions, Mic } from 'lucide-react';
import { AnimeItem } from '../../types/anime';
import { useWatchlist } from '../../context/WatchlistContext';
import { usePreferences } from '../../context/PreferencesContext';
import { api } from '../../services/api';

interface AnimeCardProps {
  anime: AnimeItem;
  rank?: number;
  showEpisodeInfo?: boolean;
  className?: string;
}

const AnimeCardComponent: React.FC<AnimeCardProps> = ({
  anime,
  rank,
  showEpisodeInfo = false,
  className = '',
}) => {
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const { getDisplayTitle } = usePreferences();
  const navigate = useNavigate();
  const inWatchlist = isInWatchlist(anime.id);
  const [imgError, setImgError] = useState(false);

  const displayTitle = getDisplayTitle(anime.title, 'Unknown Title');
  const secondaryTitle =
    anime.title?.romaji && anime.title.romaji !== displayTitle
      ? anime.title.romaji
      : anime.title?.native || '';

  const coverSrc = imgError
    ? '/logo_cropped.png'
    : anime.coverImage?.large ||
      anime.coverImage?.extraLarge ||
      anime.coverImage?.medium ||
      anime.bannerImage ||
      '/logo_cropped.png';

  const epBadgeText = anime.latestEpisode
    ? `${anime.latestEpisode}`
    : anime.episodes && anime.episodes > 0
    ? `${anime.episodes}`
    : null;

  const isPlayable = anime.status !== 'NOT_YET_RELEASED';

  const handleWatchlistClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWatchlist(anime.id, anime);
  };

  const handlePlayClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    api.primeAnimeSummary(anime);
    navigate(isPlayable ? `/watch/${anime.id}` : `/anime/${anime.id}`, { state: { anime } });
  };

  const handleCardClick = () => {
    api.primeAnimeSummary(anime);
  };

  const handleMouseEnter = () => {
    api.prefetchAnimeDetails(anime.id);
  };

  const handleTouchStart = () => {
    api.preloadRouteChunk('details');
    api.primeAnimeSummary(anime);
  };

  return (
    <div className={`group relative flex flex-col ${className}`}>
      {/* Poster Image Container */}
      <Link
        to={`/anime/${anime.id}`}
        state={{ anime }}
        onClick={handleCardClick}
        onMouseEnter={handleMouseEnter}
        onTouchStart={handleTouchStart}
        className="relative block aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#14141D] border border-white/[0.08] group-hover:border-[#F01428]/80 shadow-md shadow-black/40 transition-all duration-200 group-hover:shadow-[0_8px_22px_rgba(240,20,40,0.28)] group-hover:-translate-y-1"
      >
        <img
          src={coverSrc}
          alt={displayTitle}
          loading="lazy"
          decoding="async"
          width="240"
          height="360"
          onError={() => setImgError(true)}
          className={`h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-105 ${
            imgError ? 'p-6 object-contain bg-[#121218]' : ''
          }`}
        />

        {/* Subtle Bottom Poster Gradient for Badge Legibility */}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none z-10" />

        {/* Top-Right Rating Pill */}
        {anime.rating > 0 && (
          <div className="absolute top-2 right-2 z-10 pointer-events-none">
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-amber-400 border border-white/10">
              <Star className="w-2.5 h-2.5 fill-amber-400" />
              {anime.rating}
            </span>
          </div>
        )}

        {/* Top-Left Format / Upcoming Tag */}
        <div className="absolute top-2 left-2 z-10 pointer-events-none">
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[#E0E0EC] border border-white/10 uppercase">
            {anime.status === 'NOT_YET_RELEASED' ? 'Upcoming' : anime.format || 'TV'}
          </span>
        </div>

        {/* Bottom-Left Compact Sub / Dub / Episode Tick Badges (HiAnime-inspired clarity) */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none z-10">
          <div className="flex items-center gap-1 flex-wrap">
            {anime.subAvailable && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/85 text-black shadow-sm">
                <Captions className="w-2.5 h-2.5" />
                {epBadgeText || 'SUB'}
              </span>
            )}
            {anime.dubAvailable && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-400/90 text-black shadow-sm">
                <Mic className="w-2.5 h-2.5" />
                DUB
              </span>
            )}
            {anime.isHindiDubbed && (
              <span className="inline-flex items-center text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-400/90 text-black">
                HI
              </span>
            )}
          </div>

          {anime.episodes > 0 && !anime.subAvailable && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/80 text-[#C8C8D8] border border-white/10">
              {anime.episodes} EP
            </span>
          )}
        </div>

        {/* Rank Numeral Overlay if specified */}
        {rank !== undefined && (
          <div className="absolute top-2 left-2 z-20 pointer-events-none">
            <span
              className={`text-2xl sm:text-3xl font-black font-display italic tracking-tighter drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)] ${
                rank <= 3
                  ? 'text-transparent bg-clip-text bg-gradient-to-t from-[#F01428] via-[#FF4D61] to-white'
                  : 'text-white/90'
              }`}
            >
              {String(rank).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Quick Hover Preview & Actions Overlay (Desktop Smooth Reveal) */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B10]/95 via-[#0B0B10]/65 to-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-between p-2.5 z-20">
          {/* Top-right Watchlist button on hover */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleWatchlistClick}
              aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              className={`p-1.5 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 ${
                inWatchlist
                  ? 'bg-[#F01428] text-white shadow-md shadow-[#F01428]/50'
                  : 'bg-black/70 hover:bg-[#F01428] text-white border border-white/15'
              }`}
            >
              {inWatchlist ? (
                <BookmarkCheck className="w-3.5 h-3.5 fill-white" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Center Play Button */}
          <div className="flex items-center justify-center my-auto">
            <button
              type="button"
              onClick={handlePlayClick}
              aria-label={isPlayable ? 'Watch Now' : 'View Anime'}
              className="w-11 h-11 rounded-full bg-[#F01428] hover:bg-[#ff2035] text-white flex items-center justify-center shadow-xl shadow-[#F01428]/60 ring-4 ring-[#F01428]/25 transform scale-90 group-hover:scale-100 transition-all duration-200 cursor-pointer active:scale-95"
            >
              <Play className="w-4 h-4 fill-white translate-x-0.5" />
            </button>
          </div>

          {/* Bottom Synopsis & Genres Preview */}
          <div className="space-y-1.5">
            {anime.description && (
              <p className="text-[11px] text-[#D0D0DE] line-clamp-2 leading-snug">
                {anime.description}
              </p>
            )}
            {Array.isArray(anime.genres) && anime.genres.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {anime.genres.slice(0, 2).map(g => (
                  <span
                    key={g}
                    className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-white/90"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </Link>

      {/* Card Metadata Below Poster */}
      <div className="pt-2 flex flex-col flex-grow">
        <Link
          to={`/anime/${anime.id}`}
          state={{ anime }}
          onClick={handleCardClick}
          onMouseEnter={handleMouseEnter}
          onTouchStart={handleTouchStart}
          className="text-xs sm:text-sm font-semibold text-[#F4F4F7] group-hover:text-[#F01428] transition-colors duration-150 line-clamp-1 leading-snug"
          title={displayTitle}
        >
          {displayTitle}
        </Link>

        {secondaryTitle && (
          <span className="text-[10px] text-[#7A7A90] line-clamp-1 mt-0.5" title={secondaryTitle}>
            {secondaryTitle}
          </span>
        )}

        <div className="mt-1 flex items-center justify-between text-[11px] text-[#9E9EB2]">
          <span className="flex items-center gap-1">
            <span>{anime.format || 'TV'}</span>
            <span>•</span>
            <span>{anime.duration ? `${anime.duration}m` : anime.year || ''}</span>
          </span>
          <span className="font-medium text-[#B8B8CC]">
            {anime.status === 'NOT_YET_RELEASED'
              ? `${anime.year || 'TBA'}`
              : showEpisodeInfo && anime.latestEpisode
              ? `EP ${anime.latestEpisode}`
              : anime.episodes > 0
              ? `${anime.episodes} EP`
              : `${anime.year || ''}`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const AnimeCard = memo(AnimeCardComponent);
