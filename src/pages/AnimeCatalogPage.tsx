import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Filter,
  Search,
  RotateCcw,
  X,
  SlidersHorizontal,
  Loader2,
  ChevronRight,
  ChevronLeft,
  Check,
  Home,
} from 'lucide-react';
import { api } from '../services/api';
import { AnimeItem } from '../types/anime';
import { ALL_ANIME_GENRES, AZ_LETTERS } from '../constants/animeConstants';
import { AnimeCard } from '../components/cards/AnimeCard';
import { CardSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { AdsterraNativeBanner } from '../components/ads/adsterra';

const FORMATS = [
  { label: 'All', value: 'ALL' },
  { label: 'TV', value: 'TV' },
  { label: 'Movie', value: 'MOVIE' },
  { label: 'OVA', value: 'OVA' },
  { label: 'ONA', value: 'ONA' },
  { label: 'Special', value: 'SPECIAL' },
  { label: 'Music', value: 'MUSIC' },
];

const STATUSES = [
  { label: 'All', value: 'ALL' },
  { label: 'Currently Airing', value: 'RELEASING' },
  { label: 'Finished Airing', value: 'FINISHED' },
  { label: 'Upcoming', value: 'NOT_YET_RELEASED' },
];

const COUNTRY_OPTIONS = [
  { label: 'All Origins', value: 'ALL' },
  { label: 'Japan (Anime)', value: 'JP' },
  { label: 'China (Donghua)', value: 'CN' },
  { label: 'South Korea (Aeni)', value: 'KR' },
];

const SCORE_OPTIONS = [
  { label: 'All Scores', value: 'ALL' },
  { label: '(10) Masterpiece', value: '10' },
  { label: '(9+) Great', value: '9' },
  { label: '(8+) Very Good', value: '8' },
  { label: '(7+) Good', value: '7' },
  { label: '(6+) Fine', value: '6' },
  { label: '(5+) Average', value: '5' },
  { label: '(4+) Bad', value: '4' },
];

const SEASONS = [
  { label: 'All', value: 'ALL' },
  { label: 'Spring', value: 'SPRING' },
  { label: 'Summer', value: 'SUMMER' },
  { label: 'Fall', value: 'FALL' },
  { label: 'Winter', value: 'WINTER' },
];

const LANGUAGES = [
  { label: 'All', value: 'ALL' },
  { label: 'SUB', value: 'SUB' },
  { label: 'DUB', value: 'DUB' },
  { label: 'Hindi Dub', value: 'HINDI' },
];

const SORT_OPTIONS = [
  { label: 'Popularity', value: 'popularity' },
  { label: 'Trending', value: 'trending' },
  { label: 'Score (Highest)', value: 'rating' },
  { label: 'Most Favorite', value: 'favorites' },
  { label: 'Recently Updated', value: 'updated' },
  { label: 'Recently Added', value: 'recently_added' },
  { label: 'Released Date (Newest)', value: 'newest' },
  { label: 'Number of Episodes', value: 'episodes' },
  { label: 'Name A-Z', value: 'title' },
];

const YEAR_OPTIONS = Array.from({ length: 47 }, (_, i) => String(2026 - i));

interface FilterState {
  q: string;
  genres: string[];
  format: string;
  status: string;
  country: string;
  minScore: string;
  season: string;
  language: string;
  startYear: string;
  endYear: string;
  az: string;
  sort: string;
  page: number;
}

function parseParams(sp: URLSearchParams): FilterState {
  const genresParam = sp.get('genres') || sp.get('genre') || '';
  const genres = genresParam
    ? genresParam
        .split(',')
        .map(g => g.trim())
        .filter(g => g && g !== 'ALL')
    : [];

  return {
    q: sp.get('q') || '',
    genres,
    format: sp.get('format') || sp.get('type') || 'ALL',
    status: sp.get('status') || 'ALL',
    country: sp.get('country') || 'ALL',
    minScore: sp.get('minScore') || sp.get('score') || 'ALL',
    season: sp.get('season') || 'ALL',
    language: sp.get('language') || 'ALL',
    startYear: sp.get('startYear') || sp.get('year') || 'ALL',
    endYear: sp.get('endYear') || 'ALL',
    az: sp.get('az') || 'All',
    sort: sp.get('sort') || 'popularity',
    page: Math.max(1, parseInt(sp.get('page') || '1', 10) || 1),
  };
}

export const AnimeCatalogPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Active applied filters (synced with URL)
  const [applied, setApplied] = useState<FilterState>(() => parseParams(searchParams));
  // Draft filters (allows user to pick multiple controls + genres then hit Apply Filters)
  const [draft, setDraft] = useState<FilterState>(() => parseParams(searchParams));

  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [items, setItems] = useState<AnimeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);

  // Sync URL query param changes (e.g. clicking Footer A-Z or Navbar link) into applied + draft
  useEffect(() => {
    const parsed = parseParams(searchParams);
    setApplied(parsed);
    setDraft(parsed);
  }, [searchParams]);

  const syncToUrl = useCallback(
    (next: FilterState) => {
      const sp = new URLSearchParams();
      if (next.q.trim()) sp.set('q', next.q.trim());
      if (next.genres.length > 0) sp.set('genres', next.genres.join(','));
      if (next.format !== 'ALL') sp.set('format', next.format);
      if (next.status !== 'ALL') sp.set('status', next.status);
      if (next.country !== 'ALL') sp.set('country', next.country);
      if (next.minScore !== 'ALL') sp.set('minScore', next.minScore);
      if (next.season !== 'ALL') sp.set('season', next.season);
      if (next.language !== 'ALL') sp.set('language', next.language);
      if (next.startYear !== 'ALL') sp.set('startYear', next.startYear);
      if (next.endYear !== 'ALL') sp.set('endYear', next.endYear);
      if (next.az !== 'All') sp.set('az', next.az);
      if (next.sort !== 'popularity') sp.set('sort', next.sort);
      if (next.page > 1) sp.set('page', String(next.page));
      setSearchParams(sp);
    },
    [setSearchParams]
  );

  // Fetch filtered anime whenever applied filters or page changes
  useEffect(() => {
    let active = true;
    setIsLoading(true);

    const startYr = applied.startYear !== 'ALL' ? parseInt(applied.startYear, 10) : undefined;
    const endYr = applied.endYear !== 'ALL' ? parseInt(applied.endYear, 10) : undefined;
    const scoreVal = applied.minScore !== 'ALL' ? parseInt(applied.minScore, 10) : undefined;

    api
      .searchAnime({
        q: applied.q || undefined,
        genres: applied.genres.length > 0 ? applied.genres : undefined,
        format: applied.format !== 'ALL' ? applied.format : undefined,
        status: applied.status !== 'ALL' ? applied.status : undefined,
        country: applied.country !== 'ALL' ? applied.country : undefined,
        minScore: scoreVal,
        startYear: startYr,
        endYear: endYr,
        season: applied.season !== 'ALL' ? applied.season : undefined,
        language: applied.language !== 'ALL' ? applied.language : undefined,
        az: applied.az !== 'All' ? applied.az : undefined,
        sort: applied.sort,
        page: applied.page,
        perPage: 24,
      })
      .then(res => {
        if (!active) return;
        setItems(res.items || []);
        setTotalCount(res.total || (res.items || []).length);
        setHasNextPage(Boolean(res.hasNextPage));
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applied]);

  const handleApplyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const next = { ...draft, page: 1 };
    setApplied(next);
    syncToUrl(next);
    setIsMobileFilterOpen(false);
  };

  const handleClearAll = () => {
    const empty: FilterState = {
      q: '',
      genres: [],
      format: 'ALL',
      status: 'ALL',
      country: 'ALL',
      minScore: 'ALL',
      season: 'ALL',
      language: 'ALL',
      startYear: 'ALL',
      endYear: 'ALL',
      az: 'All',
      sort: 'popularity',
      page: 1,
    };
    setDraft(empty);
    setApplied(empty);
    setSearchParams({});
    setIsMobileFilterOpen(false);
  };

  const toggleDraftGenre = (genreName: string) => {
    setDraft(prev => {
      const exists = prev.genres.some(g => g.toLowerCase() === genreName.toLowerCase());
      const genres = exists
        ? prev.genres.filter(g => g.toLowerCase() !== genreName.toLowerCase())
        : [...prev.genres, genreName];
      return { ...prev, genres };
    });
  };

  const removeAppliedFilter = (key: keyof FilterState, value?: string) => {
    let next: FilterState;
    if (key === 'genres' && value) {
      next = { ...applied, genres: applied.genres.filter(g => g !== value), page: 1 };
    } else if (key === 'q') {
      next = { ...applied, q: '', page: 1 };
    } else if (key === 'az') {
      next = { ...applied, az: 'All', page: 1 };
    } else if (key === 'sort') {
      next = { ...applied, sort: 'popularity', page: 1 };
    } else {
      next = { ...applied, [key]: 'ALL', page: 1 };
    }
    setDraft(next);
    setApplied(next);
    syncToUrl(next);
  };

  const handleLoadMore = () => {
    if (isLoadingMore || !hasNextPage) return;
    setIsLoadingMore(true);
    const nextPage = applied.page + 1;
    const startYr = applied.startYear !== 'ALL' ? parseInt(applied.startYear, 10) : undefined;
    const endYr = applied.endYear !== 'ALL' ? parseInt(applied.endYear, 10) : undefined;
    const scoreVal = applied.minScore !== 'ALL' ? parseInt(applied.minScore, 10) : undefined;

    api
      .searchAnime({
        q: applied.q || undefined,
        genres: applied.genres.length > 0 ? applied.genres : undefined,
        format: applied.format !== 'ALL' ? applied.format : undefined,
        status: applied.status !== 'ALL' ? applied.status : undefined,
        country: applied.country !== 'ALL' ? applied.country : undefined,
        minScore: scoreVal,
        startYear: startYr,
        endYear: endYr,
        season: applied.season !== 'ALL' ? applied.season : undefined,
        language: applied.language !== 'ALL' ? applied.language : undefined,
        az: applied.az !== 'All' ? applied.az : undefined,
        sort: applied.sort,
        page: nextPage,
        perPage: 24,
      })
      .then(res => {
        if (res.items && res.items.length > 0) {
          setItems(prev => {
            const seen = new Set(prev.map(p => p.id));
            return [...prev, ...res.items.filter(i => !seen.has(i.id))];
          });
          setApplied(prev => ({ ...prev, page: nextPage }));
          setHasNextPage(Boolean(res.hasNextPage));
        } else {
          setHasNextPage(false);
        }
      })
      .catch(() => {})
      .finally(() => {
        setIsLoadingMore(false);
      });
  };

  const handlePageJump = (targetPage: number) => {
    if (targetPage < 1 || targetPage === applied.page) return;
    const next = { ...applied, page: targetPage };
    setApplied(next);
    syncToUrl(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Build Active Filter Chips list
  const activeChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (applied.q) activeChips.push({ id: 'q', label: `Search: "${applied.q}"`, onRemove: () => removeAppliedFilter('q') });
  if (applied.format !== 'ALL') activeChips.push({ id: 'format', label: `Type: ${applied.format}`, onRemove: () => removeAppliedFilter('format') });
  if (applied.status !== 'ALL') activeChips.push({ id: 'status', label: `Status: ${applied.status.replace(/_/g, ' ')}`, onRemove: () => removeAppliedFilter('status') });
  if (applied.country !== 'ALL') activeChips.push({ id: 'country', label: `Origin: ${applied.country}`, onRemove: () => removeAppliedFilter('country') });
  if (applied.minScore !== 'ALL') activeChips.push({ id: 'minScore', label: `Score: ${applied.minScore}+`, onRemove: () => removeAppliedFilter('minScore') });
  if (applied.season !== 'ALL') activeChips.push({ id: 'season', label: `Season: ${applied.season}`, onRemove: () => removeAppliedFilter('season') });
  if (applied.language !== 'ALL') activeChips.push({ id: 'language', label: `Lang: ${applied.language}`, onRemove: () => removeAppliedFilter('language') });
  if (applied.startYear !== 'ALL') activeChips.push({ id: 'startYear', label: `From: ${applied.startYear}`, onRemove: () => removeAppliedFilter('startYear') });
  if (applied.endYear !== 'ALL') activeChips.push({ id: 'endYear', label: `To: ${applied.endYear}`, onRemove: () => removeAppliedFilter('endYear') });
  if (applied.az !== 'All') activeChips.push({ id: 'az', label: `Starts: ${applied.az}`, onRemove: () => removeAppliedFilter('az') });
  if (applied.sort !== 'popularity') activeChips.push({ id: 'sort', label: `Sort: ${SORT_OPTIONS.find(s => s.value === applied.sort)?.label || applied.sort}`, onRemove: () => removeAppliedFilter('sort') });
  applied.genres.forEach(g => {
    activeChips.push({ id: `genre-${g}`, label: g, onRemove: () => removeAppliedFilter('genres', g) });
  });

  const renderFilterSelects = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      {/* Keyword */}
      <div className="sm:col-span-2 lg:col-span-2 xl:col-span-2">
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">
          Keyword
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-[#F01428] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={draft.q}
            onChange={e => setDraft(prev => ({ ...prev, q: e.target.value }))}
            placeholder="Title, studio, keyword..."
            className="w-full pl-9 pr-3 py-2 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white placeholder-[#646478] border border-white/10 focus:outline-none focus:border-[#F01428]"
          />
        </div>
      </div>

      {/* Type */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Type</label>
        <select
          value={draft.format}
          onChange={e => setDraft(prev => ({ ...prev, format: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {FORMATS.map(f => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>

      {/* Status */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Status</label>
        <select
          value={draft.status}
          onChange={e => setDraft(prev => ({ ...prev, status: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {STATUSES.map(s => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* Origin */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Origin</label>
        <select
          value={draft.country}
          onChange={e => setDraft(prev => ({ ...prev, country: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {COUNTRY_OPTIONS.map(r => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>

      {/* Score */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Score</label>
        <select
          value={draft.minScore}
          onChange={e => setDraft(prev => ({ ...prev, minScore: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {SCORE_OPTIONS.map(sc => (
            <option key={sc.value} value={sc.value}>{sc.label}</option>
          ))}
        </select>
      </div>

      {/* Season */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Season</label>
        <select
          value={draft.season}
          onChange={e => setDraft(prev => ({ ...prev, season: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {SEASONS.map(s => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* Language */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Language</label>
        <select
          value={draft.language}
          onChange={e => setDraft(prev => ({ ...prev, language: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {LANGUAGES.map(l => (
            <option key={l.value} value={l.value}>{l.label}</option>
          ))}
        </select>
      </div>

      {/* Start Date (Year) */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Start Year</label>
        <select
          value={draft.startYear}
          onChange={e => setDraft(prev => ({ ...prev, startYear: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          <option value="ALL">Any Year</option>
          {YEAR_OPTIONS.map(y => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      {/* End Date (Year) */}
      <div>
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">End Year</label>
        <select
          value={draft.endYear}
          onChange={e => setDraft(prev => ({ ...prev, endYear: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          <option value="ALL">Any Year</option>
          {YEAR_OPTIONS.map(y => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      {/* Sort */}
      <div className="sm:col-span-2 lg:col-span-1">
        <label className="block text-[11px] font-bold text-[#9E9EB2] mb-1 uppercase tracking-wider">Sort By</label>
        <select
          value={draft.sort}
          onChange={e => setDraft(prev => ({ ...prev, sort: e.target.value }))}
          className="w-full py-2 px-3 bg-[#1A1A25] rounded-xl text-xs sm:text-sm text-white border border-white/10 focus:outline-none focus:border-[#F01428] cursor-pointer"
        >
          {SORT_OPTIONS.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <div className="pt-20 sm:pt-24 pb-16 min-h-screen">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#9E9EB2] mb-4">
          <Link to="/" className="hover:text-white inline-flex items-center gap-1 transition-colors">
            <Home className="w-3.5 h-3.5 text-[#F01428]" /> Home
          </Link>
          <span>•</span>
          <span className="text-white font-semibold">Filter &amp; Catalog</span>
        </nav>

        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pb-5 border-b border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F01428] mb-1 font-display">
              <Filter className="w-3.5 h-3.5" /> Advanced Discovery
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-white font-heading">
              Filter Anime
            </h1>
            <p className="text-xs sm:text-sm text-[#9E9EB2] mt-1">
              Combine multiple genres, formats, scores, seasons, release years, and sorting options.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileFilterOpen(true)}
              className="lg:hidden flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1A1A25] hover:bg-[#232333] text-white text-sm font-semibold border border-white/10 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#F01428]" />
              <span>Filters</span>
              {activeChips.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F01428] text-[10px] font-bold">
                  {activeChips.length}
                </span>
              )}
            </button>
            <div className="text-xs text-[#9E9EB2] bg-white/[0.05] px-3 py-2 rounded-lg border border-white/5">
              Showing <span className="font-bold text-white">{items.length}</span>
              {totalCount > 0 ? ` of ${totalCount.toLocaleString()} titles` : ' titles'}
            </div>
          </div>
        </div>

        {/* Desktop HiAnime-Inspired Dual-Area Filter Card */}
        <form
          onSubmit={handleApplyFilters}
          className="hidden lg:block bg-[#111118] border border-white/[0.08] rounded-2xl p-5 mb-6 shadow-xl space-y-5"
        >
          {renderFilterSelects()}

          {/* Multi-Select Genre Pill Grid */}
          <div className="pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-[#C8C8D8] uppercase tracking-wider">
                Genres &amp; Themes (Multi-Select: {draft.genres.length} selected)
              </span>
              {draft.genres.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft(prev => ({ ...prev, genres: [] }))}
                  className="text-[11px] text-[#F01428] hover:underline font-semibold cursor-pointer"
                >
                  Clear genres
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ALL_ANIME_GENRES.map(g => {
                const selected = draft.genres.some(sel => sel.toLowerCase() === g.name.toLowerCase());
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleDraftGenre(g.name)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer active:scale-95 ${
                      selected
                        ? 'bg-[#F01428] text-white border-[#F01428] shadow-sm shadow-[#F01428]/40'
                        : 'bg-[#181822] text-[#B4B4C8] border-white/[0.08] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />}
                    <span>{g.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* A-Z Quick Prefix Bar & Apply/Clear Buttons */}
          <div className="pt-4 border-t border-white/[0.06] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-xs font-bold text-[#9E9EB2] mr-1.5">A-Z:</span>
              {AZ_LETTERS.map(letter => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => setDraft(prev => ({ ...prev, az: letter }))}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                    draft.az === letter
                      ? 'bg-[#F01428] text-white'
                      : 'bg-white/[0.05] text-[#9E9EB2] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {letter}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button type="submit" variant="primary" size="md">
                Apply Filters
              </Button>
              <Button type="button" variant="secondary" size="md" onClick={handleClearAll} icon={<RotateCcw className="w-3.5 h-3.5" />}>
                Clear All
              </Button>
            </div>
          </div>
        </form>

        {/* Active Selected Filter Chips */}
        {activeChips.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#9E9EB2] uppercase tracking-wider mr-1">
              Active:
            </span>
            {activeChips.map(chip => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F01428]/15 hover:bg-[#F01428]/30 text-xs font-semibold text-[#FF6B7B] border border-[#F01428]/40 transition-all duration-150 cursor-pointer active:scale-95"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs font-bold text-[#9E9EB2] hover:text-white underline underline-offset-2 ml-1 cursor-pointer"
            >
              Clear All
            </button>
          </div>
        )}

        {/* Mobile Slide-Over Filter Drawer */}
        {isMobileFilterOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-black/80 backdrop-blur-md flex justify-end animate-fade-in"
            onClick={() => setIsMobileFilterOpen(false)}
          >
            <form
              onSubmit={handleApplyFilters}
              onClick={e => e.stopPropagation()}
              className="w-[88vw] max-w-md bg-[#0F0F15] h-full p-5 overflow-y-auto space-y-5 border-l border-white/10 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="text-lg font-bold text-white font-heading flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#F01428]" /> Filters
                </h3>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  aria-label="Close filter drawer"
                  className="p-1.5 rounded-lg text-[#9E9EB2] hover:text-white bg-white/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {renderFilterSelects()}

              <div>
                <label className="block text-[11px] font-bold text-[#9E9EB2] mb-2 uppercase tracking-wider">
                  Genres ({draft.genres.length} selected)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto p-1">
                  {ALL_ANIME_GENRES.map(g => {
                    const selected = draft.genres.some(sel => sel.toLowerCase() === g.name.toLowerCase());
                    return (
                      <button
                        key={g.name}
                        type="button"
                        onClick={() => toggleDraftGenre(g.name)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#F01428] text-white border-[#F01428]'
                            : 'bg-[#1A1A25] text-[#B4B4C8] border-white/10'
                        }`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex gap-2 sticky bottom-0 bg-[#0F0F15] pb-2">
                <Button type="submit" variant="primary" fullWidth>
                  Apply Filters
                </Button>
                <Button type="button" variant="secondary" onClick={handleClearAll}>
                  Clear
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Adsterra Native Banner */}
        <AdsterraNativeBanner title="Sponsored Catalog Discoveries" />

        {/* Results Heading */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg sm:text-xl font-black text-white font-heading flex items-center gap-2">
            <span className="w-1.5 h-5 bg-[#F01428] rounded-full" />
            <span>Filter Results</span>
          </h2>
          <span className="text-xs text-[#9E9EB2]">Page {applied.page}</span>
        </div>

        {/* Content Grid (6 columns on desktop) */}
        {isLoading && items.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
            {Array.from({ length: 18 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon="search"
            title="No Anime Found"
            description="We couldn't find any anime matching your selected filters. Try removing a filter or clearing all filters."
            actionText="Clear All Filters"
            onAction={handleClearAll}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
            {items.map(anime => (
              <AnimeCard key={anime.id} anime={anime} />
            ))}
          </div>
        )}

        {/* Pagination & Load More Controls */}
        {(items.length > 0 || hasNextPage) && (
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-white/[0.06]">
            {/* Page-by-Page Navigator */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={applied.page <= 1}
                onClick={() => handlePageJump(applied.page - 1)}
                className="p-2 rounded-lg bg-[#15151E] hover:bg-[#F01428] text-white disabled:opacity-35 border border-white/10 transition-colors cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {[applied.page - 1, applied.page, applied.page + 1]
                .filter(p => p >= 1 && (p <= applied.page || hasNextPage))
                .map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePageJump(p)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      p === applied.page
                        ? 'bg-[#F01428] text-white border-[#F01428]'
                        : 'bg-[#15151E] text-[#9E9EB2] hover:text-white border-white/10'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              <button
                type="button"
                disabled={!hasNextPage}
                onClick={() => handlePageJump(applied.page + 1)}
                className="p-2 rounded-lg bg-[#15151E] hover:bg-[#F01428] text-white disabled:opacity-35 border border-white/10 transition-colors cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Load More Button */}
            {hasNextPage ? (
              <Button
                variant="secondary"
                size="md"
                disabled={isLoadingMore}
                onClick={handleLoadMore}
                className="min-w-[200px]"
              >
                {isLoadingMore ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#F01428]" />
                    Loading More...
                  </span>
                ) : (
                  'Load More Anime'
                )}
              </Button>
            ) : (
              <span className="text-xs text-[#646478]">End of filtered results</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
