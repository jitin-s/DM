import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  Bookmark,
  Menu,
  X,
  ChevronLeft,
  Flame,
  TrendingUp,
  Star,
  PlayCircle,
  Film,
  Tv,
  Calendar,
  Tag,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Clock,
  Loader2,
  Home,
  User,
  LogIn,
} from 'lucide-react';
import { useWatchlist } from '../../context/WatchlistContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { AnimeItem } from '../../types/anime';
import { ALL_ANIME_GENRES } from '../../constants/animeConstants';
import { AdsterraSmartlinkButton } from '../ads/adsterra';
import { AvatarWithFrame } from '../common/AvatarWithFrame';

interface NavbarProps {
  onOpenSearch: () => void;
}

const PRIMARY_NAV_LINKS = [
  { name: 'Home', path: '/', wideOnly: false },
  { name: 'Movies', path: '/movies', wideOnly: false },
  { name: 'Most Popular', path: '/filter?sort=popularity', wideOnly: false },
  { name: 'Recently Added', path: '/filter?sort=recently_added', wideOnly: true },
  { name: 'Upcoming', path: '/filter?status=NOT_YET_RELEASED', wideOnly: true },
  { name: 'Schedule', path: '/schedule', wideOnly: false },
];

const DRAWER_LINKS = [
  { name: 'Home', path: '/', icon: Home },
  { name: 'Top Airing', path: '/filter?status=RELEASING&sort=trending', icon: PlayCircle },
  { name: 'Most Popular', path: '/filter?sort=popularity', icon: TrendingUp },
  { name: 'Recently Added', path: '/filter?sort=recently_added', icon: Sparkles },
  { name: 'Upcoming', path: '/filter?status=NOT_YET_RELEASED', icon: Clock },
  { name: 'Movies', path: '/movies', icon: Film },
  { name: 'TV Series', path: '/filter?format=TV', icon: Tv },
  { name: 'OVAs', path: '/filter?format=OVA', icon: Flame },
  { name: 'ONAs', path: '/filter?format=ONA', icon: Star },
  { name: 'Specials', path: '/filter?format=SPECIAL', icon: Star },
  { name: 'Schedule', path: '/schedule', icon: Calendar },
  { name: 'All Genres', path: '/genres', icon: Tag },
];

export const Navbar: React.FC<NavbarProps> = ({ onOpenSearch }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isPickingRandom, setIsPickingRandom] = useState(false);

  // Desktop inline search state
  const [inlineQuery, setInlineQuery] = useState('');
  const [inlineResults, setInlineResults] = useState<AnimeItem[]>([]);
  const [isInlineSearching, setIsInlineSearching] = useState(false);
  const [showInlineDropdown, setShowInlineDropdown] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { watchlistIds } = useWatchlist();
  const { titleLanguage, toggleTitleLanguage, getDisplayTitle } = usePreferences();
  const { authState, user, profile, isPremium, openAuthModal, openProfileModal } = useAuth();
  const displayName =
    profile?.displayName ||
    profile?.username ||
    (user?.user_metadata?.full_name as string) ||
    (user?.user_metadata?.name as string) ||
    user?.email?.split('@')[0] ||
    'Account';
  const avatarUrl =
    profile?.avatarUrl ||
    (user?.user_metadata?.avatar_url as string) ||
    (user?.user_metadata?.picture as string) ||
    null;
  const activeFrame = isPremium ? profile?.settings?.avatarFrame || 'royal_gold' : 'none';

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 16);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowInlineDropdown(false);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Close menus on route change
  useEffect(() => {
    setIsDrawerOpen(false);
    setShowInlineDropdown(false);
  }, [location.pathname, location.search]);

  // Escape closes drawer or inline search dropdown
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDrawerOpen(false);
        setShowInlineDropdown(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounced live search suggestions for desktop header bar
  useEffect(() => {
    const trimmed = inlineQuery.trim();
    if (!trimmed) {
      setInlineResults([]);
      setIsInlineSearching(false);
      setHighlightedIdx(-1);
      return;
    }

    setIsInlineSearching(true);
    let active = true;
    const timer = setTimeout(() => {
      api
        .searchAnime({ q: trimmed, perPage: 6 })
        .then(res => {
          if (!active) return;
          // Deduplicate suggestions cleanly by id
          const seen = new Set<string>();
          const unique = (res.items || []).filter(item => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          });
          setInlineResults(unique);
          setHighlightedIdx(-1);
        })
        .catch(() => {
          if (active) setInlineResults([]);
        })
        .finally(() => {
          if (active) setIsInlineSearching(false);
        });
    }, 240);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [inlineQuery]);

  const handleInlineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (highlightedIdx >= 0 && inlineResults[highlightedIdx]) {
      const target = inlineResults[highlightedIdx];
      navigate(`/anime/${target.id}`);
      setShowInlineDropdown(false);
      setInlineQuery('');
      return;
    }
    if (inlineQuery.trim()) {
      navigate(`/filter?q=${encodeURIComponent(inlineQuery.trim())}`);
      setShowInlineDropdown(false);
    }
  };

  const handleInlineKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showInlineDropdown || inlineResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx(prev => (prev + 1) % inlineResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx(prev => (prev <= 0 ? inlineResults.length - 1 : prev - 1));
    }
  };

  const handleRandomAnime = async () => {
    if (isPickingRandom) return;
    setIsPickingRandom(true);
    api.preloadRouteChunk('details');
    try {
      const anime = await api.getRandomAnime();
      if (anime?.id) {
        api.primeAnimeSummary(anime);
        navigate(`/anime/${anime.id}`, { state: { anime } });
      } else {
        navigate('/filter?sort=trending');
      }
    } catch {
      navigate('/filter?sort=trending');
    } finally {
      setIsPickingRandom(false);
    }
  };

  const checkIsActive = (linkPath: string) => {
    const [base, query] = linkPath.split('?');
    if (location.pathname !== base) return false;
    if (!query) return !location.search;
    return location.search === `?${query}`;
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-[2147483640] transition-all duration-200 ${
          isScrolled
            ? 'bg-[#08080A]/95 backdrop-blur-xl border-b border-white/[0.08] shadow-lg shadow-black/60 py-2.5'
            : 'bg-gradient-to-b from-[#08080A]/95 via-[#08080A]/65 to-transparent py-3'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 h-11 flex items-center justify-between gap-2">
          {/* Left: Drawer Toggle + Brand Logo + Desktop Inline Search */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Toggle navigation menu"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#C4C4D4] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 transition-all duration-150 active:scale-95 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Link
              to="/"
              className="inline-flex items-center h-9 group transition-transform duration-150 active:scale-95 shrink-0"
            >
              <div className="relative h-7 sm:h-8 flex items-center">
                <img
                  src="/logo_cropped.png"
                  alt="DEVILMOTION"
                  className="h-full w-auto max-w-[112px] sm:max-w-[138px] min-[1420px]:max-w-[150px] object-contain drop-shadow-[0_0_12px_rgba(240,20,40,0.35)] group-hover:drop-shadow-[0_0_20px_rgba(240,20,40,0.6)] transition-all duration-200"
                />
              </div>
            </Link>

            {/* Desktop Inline Search Bar with Integrated Filter Pill & Suggestions */}
            <div ref={searchBoxRef} className="relative hidden xl:block w-[144px] min-[1420px]:w-[225px] shrink-0">
              <form
                onSubmit={handleInlineSubmit}
                className="h-9 flex items-center bg-[#14141D] hover:bg-[#181823] border border-white/10 focus-within:border-[#F01428]/70 rounded-lg px-2.5 transition-colors shadow-inner"
              >
                <Search className="w-4 h-4 text-[#F01428] shrink-0 mr-2" />
                <input
                  type="text"
                  value={inlineQuery}
                  onFocus={() => setShowInlineDropdown(true)}
                  onChange={e => {
                    setInlineQuery(e.target.value);
                    setShowInlineDropdown(true);
                  }}
                  onKeyDown={handleInlineKeyDown}
                  placeholder="Search anime..."
                  aria-label="Search anime"
                  className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-[#7A7A90] focus:outline-none min-w-0"
                />
                {isInlineSearching && (
                  <Loader2 className="w-3.5 h-3.5 text-[#F01428] animate-spin shrink-0 mr-1.5" />
                )}
                {inlineQuery && !isInlineSearching && (
                  <button
                    type="button"
                    onClick={() => {
                      setInlineQuery('');
                      setInlineResults([]);
                    }}
                    aria-label="Clear search"
                    className="p-0.5 text-[#7A7A90] hover:text-white mr-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <Link
                  to="/filter"
                  title="Advanced Filter"
                  className="ml-1 px-2 py-0.5 rounded-md bg-white/[0.08] hover:bg-[#F01428] text-[11px] font-bold text-[#E0E0EC] hover:text-white transition-colors shrink-0 flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span className="hidden min-[1420px]:inline">Filter</span>
                </Link>
              </form>

              {/* Live Search Suggestions Popover */}
              {showInlineDropdown && inlineQuery.trim() && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-[#12121A] border border-white/10 rounded-xl shadow-2xl overflow-hidden z-50 animate-dropdown-enter">
                  {isInlineSearching && inlineResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#9E9EB2] flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 text-[#F01428] animate-spin" />
                      <span>Searching archives...</span>
                    </div>
                  ) : inlineResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#9E9EB2]">
                      No matching titles for "<span className="text-white">{inlineQuery}</span>"
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05]">
                      {inlineResults.map((item, idx) => {
                        const title = getDisplayTitle(item.title);
                        return (
                          <Link
                            key={item.id}
                            to={`/anime/${item.id}`}
                            state={{ anime: item }}
                            onMouseEnter={() => api.prefetchAnimeDetails(item.id)}
                            onClick={() => {
                              api.primeAnimeSummary(item);
                              setShowInlineDropdown(false);
                              setInlineQuery('');
                            }}
                            className={`flex items-center gap-3 p-2.5 transition-colors ${
                              idx === highlightedIdx ? 'bg-[#F01428]/20' : 'hover:bg-white/[0.05]'
                            }`}
                          >
                            <img
                              src={item.coverImage?.medium || item.coverImage?.large || '/logo_cropped.png'}
                              alt={title}
                              className="w-10 h-14 rounded-md object-cover shrink-0 bg-[#181822]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{title}</div>
                              {item.title?.romaji && item.title.romaji !== title && (
                                <div className="text-[10px] text-[#8E8EA4] truncate">{item.title.romaji}</div>
                              )}
                              <div className="flex items-center gap-1.5 mt-1 text-[10px] text-[#9E9EB2]">
                                <span className="text-amber-400 font-bold">★ {item.rating || '8.0'}</span>
                                <span>•</span>
                                <span>{item.format || 'TV'}</span>
                                <span>•</span>
                                <span>{item.year || ''}</span>
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                      <Link
                        to={`/filter?q=${encodeURIComponent(inlineQuery.trim())}`}
                        onClick={() => setShowInlineDropdown(false)}
                        className="block py-2.5 text-center text-xs font-bold text-[#F01428] hover:bg-[#F01428] hover:text-white transition-colors bg-[#171722]"
                      >
                        View all results →
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center: Compact Primary Navigation Links */}
          <nav className="hidden xl:flex items-center gap-0.5 min-[1420px]:gap-1 min-w-0">
            {PRIMARY_NAV_LINKS.map(link => {
              const active = checkIsActive(link.path);
              return (
                <Link
                  key={link.name}
                  to={link.path}
                  onMouseEnter={() => {
                    if (link.path === '/movies') api.preloadRouteChunk('movies');
                    else if (link.path === '/schedule') api.preloadRouteChunk('schedule');
                    else if (link.path.startsWith('/filter')) api.preloadRouteChunk('filter');
                  }}
                  className={`relative h-9 items-center justify-center px-2 min-[1420px]:px-2.5 text-xs font-semibold leading-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 ${
                    link.wideOnly ? 'hidden min-[1420px]:inline-flex' : 'inline-flex'
                  } ${
                    active
                      ? 'text-white bg-white/[0.08]'
                      : 'text-[#A8A8BC] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="leading-none">{link.name}</span>
                  {active && (
                    <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-4 h-0.5 bg-[#F01428] rounded-full shadow-[0_0_8px_#F01428]" />
                  )}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={handleRandomAnime}
              disabled={isPickingRandom}
              title="Open Random Anime"
              className="h-9 inline-flex items-center justify-center gap-1.5 px-2 min-[1420px]:px-2.5 text-xs font-semibold leading-none rounded-lg text-[#A8A8BC] hover:text-white hover:bg-white/[0.05] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 active:scale-95"
            >
              <Shuffle className={`w-3.5 h-3.5 text-[#F01428] shrink-0 ${isPickingRandom ? 'animate-spin' : ''}`} />
              <span className="leading-none">Random</span>
            </button>
          </nav>

          {/* Right: EN/JP Toggle, VIP Link, Mobile Search, Watchlist (Uniform h-9 Vertical Center Alignment) */}
          <div className="flex items-center gap-2 shrink-0">
            {/* EN / JP Title Language Switcher */}
            <button
              type="button"
              onClick={toggleTitleLanguage}
              title={`Switch anime titles to ${titleLanguage === 'en' ? 'Japanese/Romaji' : 'English'}`}
              aria-label="Toggle anime title language"
              className="hidden sm:inline-flex h-9 items-center justify-center rounded-lg bg-[#15151E] border border-white/10 p-0.5 text-[10px] font-bold leading-none cursor-pointer hover:border-white/25 transition-colors shrink-0"
            >
              <span
                className={`h-full px-2 inline-flex items-center justify-center rounded-md transition-colors ${
                  titleLanguage === 'en' ? 'bg-[#F01428] text-white' : 'text-[#8E8EA4]'
                }`}
              >
                EN
              </span>
              <span
                className={`h-full px-2 inline-flex items-center justify-center rounded-md transition-colors ${
                  titleLanguage === 'jp' ? 'bg-[#F01428] text-white' : 'text-[#8E8EA4]'
                }`}
              >
                JP
              </span>
            </button>

            {/* Adsterra VIP Smartlink - Aligned identically (h-9 inline-flex items-center) */}
            <AdsterraSmartlinkButton
              variant="nav"
              label="VIP Server"
              className="hidden md:inline-flex"
            />

            {/* Mobile / Compact Search Trigger Button (opens SearchModal) */}
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Open search"
              className="xl:hidden h-9 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-semibold leading-none text-[#C4C4D4] bg-white/[0.06] hover:bg-white/[0.1] hover:text-white border border-white/10 rounded-lg transition-all duration-150 cursor-pointer shrink-0"
            >
              <Search className="w-4 h-4 text-[#F01428] shrink-0" />
              <span className="hidden sm:inline">Search</span>
            </button>

            {/* Random button on tablet screens */}
            <button
              type="button"
              onClick={handleRandomAnime}
              disabled={isPickingRandom}
              aria-label="Random anime"
              title="Random Anime"
              className="hidden sm:inline-flex xl:hidden h-9 w-9 items-center justify-center text-[#C4C4D4] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] rounded-lg border border-white/10 transition-colors cursor-pointer shrink-0"
            >
              <Shuffle className={`w-4 h-4 text-[#F01428] ${isPickingRandom ? 'animate-spin' : ''}`} />
            </button>

            {/* Watchlist Icon with badge */}
            <Link
              to="/watchlist"
              aria-label="Watchlist"
              title="Watchlist"
              className="relative h-9 w-9 inline-flex items-center justify-center text-[#C4C4D4] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] rounded-lg transition-colors border border-white/10 shrink-0"
            >
              <Bookmark className="w-4 h-4" />
              {watchlistIds.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#F01428] text-white text-[10px] font-bold flex items-center justify-center shadow-md shadow-[#F01428]/50">
                  {watchlistIds.length}
                </span>
              )}
            </Link>

            {/* Account Sign In / Profile Avatar Pill (Uniform h-9 parity — zero flash or false Sign In when LOGGED_IN) */}
            {authState === 'INITIALIZING' ? (
              <div
                aria-label="Restoring session"
                className="h-9 w-9 sm:w-24 rounded-lg bg-white/[0.06] border border-white/10 animate-pulse shrink-0"
              />
            ) : authState === 'LOGGED_IN' && user ? (
              <button
                type="button"
                onClick={openProfileModal}
                aria-label="Account profile"
                title={profile ? `${displayName} (@${profile.username})` : displayName}
                className={`h-9 inline-flex items-center gap-2 px-2 rounded-lg transition-colors cursor-pointer shrink-0 max-w-[148px] ${
                  isPremium
                    ? 'bg-gradient-to-r from-[#1A1520] to-[#1D1712] hover:from-[#241C2B] hover:to-[#281F17] border border-amber-400/45 hover:border-amber-300'
                    : 'bg-[#161620] hover:bg-[#20202D] border border-white/10 hover:border-[#F01428]/50'
                }`}
              >
                <AvatarWithFrame
                  avatarUrl={avatarUrl}
                  alt={displayName}
                  sizeClass="w-6 h-6"
                  iconClass="w-3.5 h-3.5 text-[#C4C4D4]"
                  isPremium={isPremium}
                  frame={activeFrame}
                  showCrown={isPremium}
                />
                <span className="hidden sm:inline text-xs font-bold text-white truncate">
                  {displayName}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                aria-label="Sign in"
                className="h-9 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 text-xs font-bold leading-none whitespace-nowrap rounded-lg bg-[#F01428] hover:bg-[#D01020] text-white shadow-md shadow-[#F01428]/25 transition-all active:scale-95 cursor-pointer shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Slide-Out Navigation Drawer (HiAnime-inspired quick discovery drawer) */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-[2147483645] bg-black/75 backdrop-blur-sm flex animate-fade-in"
          onClick={() => setIsDrawerOpen(false)}
        >
          <aside
            className="w-[290px] sm:w-[320px] max-w-[85vw] bg-[#0E0E15] border-r border-white/10 h-full flex flex-col shadow-2xl overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between p-4 border-b border-white/[0.08] bg-[#13131D] sticky top-0 z-10">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="flex items-center gap-1.5 text-xs font-bold text-[#C4C4D4] hover:text-white px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Close menu</span>
              </button>

              <button
                type="button"
                onClick={toggleTitleLanguage}
                className="inline-flex items-center rounded-lg bg-[#1A1A26] border border-white/10 p-0.5 text-[10px] font-bold cursor-pointer"
              >
                <span className={`px-2 py-0.5 rounded ${titleLanguage === 'en' ? 'bg-[#F01428] text-white' : 'text-[#8E8EA4]'}`}>
                  EN
                </span>
                <span className={`px-2 py-0.5 rounded ${titleLanguage === 'jp' ? 'bg-[#F01428] text-white' : 'text-[#8E8EA4]'}`}>
                  JP
                </span>
              </button>
            </div>

            <div className="p-4 space-y-5 flex-1">
              {/* Mobile Drawer Account Card / Sign In CTA */}
              {authState === 'LOGGED_IN' && user ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    openProfileModal();
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl text-left cursor-pointer transition-colors ${
                    isPremium
                      ? 'bg-gradient-to-r from-[#1A1420] to-[#1D1712] hover:brightness-110 border border-amber-400/40'
                      : 'bg-[#161622] hover:bg-[#1E1E2D] border border-white/10'
                  }`}
                >
                  <AvatarWithFrame
                    avatarUrl={avatarUrl}
                    alt={displayName}
                    sizeClass="w-9 h-9"
                    iconClass="w-4 h-4 text-[#C4C4D4]"
                    isPremium={isPremium}
                    frame={activeFrame}
                    showCrown={isPremium}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-white truncate">{displayName}</p>
                      {isPremium && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 text-[9px] font-black uppercase">
                          VIP
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9E9EB2] truncate">
                      {profile
                        ? `@${profile.username} • ${isPremium ? 'Ad-Free Royal VIP' : 'Edit Profile'}`
                        : 'Signed in • Edit Profile'}
                    </p>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    openAuthModal('login');
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#181824] hover:bg-[#222232] border border-white/15 text-xs font-bold text-white cursor-pointer transition-colors"
                >
                  <LogIn className="w-4 h-4 text-[#F01428]" />
                  <span>Sign In / Create Account</span>
                </button>
              )}

              {/* Quick Action Pills */}
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/filter"
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F01428] hover:bg-[#ff2035] text-white text-xs font-bold shadow-md shadow-[#F01428]/25 transition-all"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter Anime</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    handleRandomAnime();
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#1A1A26] hover:bg-[#232334] text-white text-xs font-bold border border-white/10 transition-all cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5 text-[#F01428]" />
                  <span>Random</span>
                </button>
              </div>

              {/* Navigation Links */}
              <nav className="space-y-1">
                {DRAWER_LINKS.map(link => {
                  const Icon = link.icon;
                  const active = checkIsActive(link.path);
                  return (
                    <Link
                      key={link.name}
                      to={link.path}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${
                        active
                          ? 'bg-[#F01428]/20 text-[#FF4D61] border border-[#F01428]/40'
                          : 'text-[#B8B8CC] hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#F01428]" />
                      <span>{link.name}</span>
                    </Link>
                  );
                })}
              </nav>

              {/* 2-Column Compact Genre List */}
              <div className="pt-4 border-t border-white/[0.08]">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">Genres</span>
                  <Link to="/genres" className="text-[11px] font-semibold text-[#F01428] hover:underline">
                    View all →
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_ANIME_GENRES.slice(0, 18).map(g => (
                    <Link
                      key={g.name}
                      to={`/filter?genres=${encodeURIComponent(g.name)}`}
                      className="px-2 py-1.5 rounded-lg text-xs font-medium text-[#A8A8BC] hover:text-white hover:bg-white/[0.06] truncate transition-colors"
                      style={{ borderLeft: `2px solid ${g.color}` }}
                    >
                      {g.name}
                    </Link>
                  ))}
                </div>
              </div>

              {/* Mobile VIP Smartlink */}
              <div className="pt-3 border-t border-white/[0.08]">
                <AdsterraSmartlinkButton
                  variant="nav"
                  label="VIP 4K Stream"
                  className="flex w-full h-10 justify-between px-3.5 text-xs"
                />
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
