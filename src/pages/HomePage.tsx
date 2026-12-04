import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Calendar,
  Clapperboard,
  PlayCircle,
  Sparkles,
  Languages,
  Globe,
  History,
  Radio,
  MessageSquare,
  User,
  Crown,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { AnimeItem } from '../types/anime';
import { useWatchlist } from '../context/WatchlistContext';
import { usePreferences } from '../context/PreferencesContext';
import { useAuth } from '../context/AuthContext';
import { HeroCarousel } from '../components/hero/HeroCarousel';
import { TrendingSection } from '../components/sections/TrendingSection';
import { FeaturedColumnsSection } from '../components/sections/FeaturedColumnsSection';
import { GenresSidebarWidget } from '../components/sections/GenresSidebarWidget';
import { Top10SidebarWidget } from '../components/sections/Top10SidebarWidget';
import { AnimeGridSection } from '../components/sections/AnimeGridSection';
import { AnimeQuoteTicker } from '../components/common/AnimeQuoteTicker';
import { AdsterraNativeBanner, AdsterraBanner300x250, AdsterraSmartlinkButton } from '../components/ads/adsterra';

export const HomePage: React.FC = () => {
  const { historyItems } = useWatchlist();
  const { settings } = usePreferences();
  const { authState, profile, isPremium, isAdmin } = useAuth();
  const [recentComments, setRecentComments] = useState<any[]>([]);
  const [trending, setTrending] = useState<AnimeItem[]>([]);
  const [popular, setPopular] = useState<AnimeItem[]>([]);
  const [airing, setAiring] = useState<AnimeItem[]>([]);
  const [favorite, setFavorite] = useState<AnimeItem[]>([]);
  const [completed, setCompleted] = useState<AnimeItem[]>([]);
  const [recentlyAdded, setRecentlyAdded] = useState<AnimeItem[]>([]);
  const [topRated, setTopRated] = useState<AnimeItem[]>([]);
  const [upcoming, setUpcoming] = useState<AnimeItem[]>([]);
  const [movies, setMovies] = useState<AnimeItem[]>([]);
  const [hindiDubbed, setHindiDubbed] = useState<AnimeItem[]>([]);
  const [englishDubbed, setEnglishDubbed] = useState<AnimeItem[]>([]);

  // Independent non-blocking section loading states
  const [loading, setLoading] = useState({
    trending: true,
    popular: true,
    airing: true,
    favorite: true,
    completed: true,
    recentlyAdded: true,
    topRated: true,
    upcoming: true,
    movies: true,
    hindi: true,
    english: true,
  });

  useEffect(() => {
    api.getTrending(1, 15)
      .then(items => setTrending(items || []))
      .finally(() => setLoading(prev => ({ ...prev, trending: false })));

    api.getPopular(1, 15)
      .then(items => setPopular(items || []))
      .finally(() => setLoading(prev => ({ ...prev, popular: false })));

    api.getAiring(1, 15)
      .then(items => setAiring(items || []))
      .finally(() => setLoading(prev => ({ ...prev, airing: false })));

    api.getMostFavorite(1, 10)
      .then(items => setFavorite(items || []))
      .finally(() => setLoading(prev => ({ ...prev, favorite: false })));

    api.getLatestCompleted(1, 12)
      .then(items => setCompleted(items || []))
      .finally(() => setLoading(prev => ({ ...prev, completed: false })));

    api.getRecentlyAdded(1, 12)
      .then(items => setRecentlyAdded(items || []))
      .finally(() => setLoading(prev => ({ ...prev, recentlyAdded: false })));

    api.getTopRated(1, 12)
      .then(items => setTopRated(items || []))
      .finally(() => setLoading(prev => ({ ...prev, topRated: false })));

    api.getUpcoming(1, 12)
      .then(items => setUpcoming(items || []))
      .finally(() => setLoading(prev => ({ ...prev, upcoming: false })));

    api.getMovies(1, 12)
      .then(res => setMovies(res.items || []))
      .finally(() => setLoading(prev => ({ ...prev, movies: false })));

    api.getHindiDubbed(1, 10)
      .then(items => setHindiDubbed(items || []))
      .finally(() => setLoading(prev => ({ ...prev, hindi: false })));

    api.getEnglishDubbed(1, 10)
      .then(items => setEnglishDubbed(items || []))
      .finally(() => setLoading(prev => ({ ...prev, english: false })));
  }, []);

  useEffect(() => {
    if (!settings.showCommentsAtHome) {
      setRecentComments([]);
      return;
    }
    let active = true;
    fetch('/api/community/recent?limit=6', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (active && Array.isArray(data?.comments)) {
          setRecentComments(data.comments);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settings.showCommentsAtHome]);

  return (
    <div className="pb-10">
      {/* 1. Featured Anime Spotlight Carousel */}
      <HeroCarousel items={trending.slice(0, 8)} />

      {/* 1.2 DevilMotion Anime Decree Ticker & VIP Smartlink / Respectful Sanctuary Greeting */}
      <AnimeQuoteTicker />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        {isPremium ? (
          <div className="rounded-2xl bg-gradient-to-r from-[#1A1420] via-[#171422] to-[#1D1612] border border-amber-400/35 p-4 sm:p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-[#F01428] flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
                <Crown className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    Royal VIP • 100% Ad-Free
                  </span>
                  {isAdmin && (
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-[#F01428]/20 text-[#FF6B7B] border border-[#F01428]/40 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      Administrator
                    </span>
                  )}
                </div>
                <p className="text-sm sm:text-base font-bold text-white mt-1">
                  Namaste &amp; Warm Welcome, {isAdmin ? 'Honorable Administrator' : 'Royal Guest'}{' '}
                  <span className="text-amber-300">{profile?.displayName || profile?.username}</span>.
                </p>
                <p className="text-xs text-[#C4C4D4]">
                  Wishing you a peaceful, ad-free anime experience across DevilMotion — thank you for guiding our community with kindness and respect.
                </p>
              </div>
            </div>
            {isAdmin && (
              <Link
                to="/admin"
                className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                <span>Open Admin Console</span>
              </Link>
            )}
          </div>
        ) : (
          <>
            {authState === 'LOGGED_IN' && profile && (
              <div className="mb-3 px-4 py-2.5 rounded-xl bg-[#12121A] border border-white/[0.08] flex items-center justify-between gap-2 text-xs text-[#D0D0E0]">
                <span>
                  Warm greetings, <strong className="text-white">{profile.displayName || profile.username}</strong> — welcome back to DevilMotion!
                </span>
                <span className="text-[11px] text-[#8E8EA4] hidden sm:inline">Enjoy your anime journey respectfully</span>
              </div>
            )}
            <AdsterraSmartlinkButton
              variant="banner"
              label="⚡ Connect to VIP 4K Stream Node — Ultra High Speed & Buffer-Free"
            />
          </>
        )}
      </div>

      {/* 2. HiAnime-Style Numbered Trending Horizontal Carousel */}
      <TrendingSection items={trending} loading={loading.trending} />

      {/* 3. 4-Column Featured Showcase: Top Airing / Most Popular / Most Favorite / Latest Completed */}
      <FeaturedColumnsSection
        airing={airing}
        popular={popular}
        favorite={favorite}
        completed={completed}
        loading={{
          airing: loading.airing,
          popular: loading.popular,
          favorite: loading.favorite,
          completed: loading.completed,
        }}
      />

      {/* 4. Main Two-Column Discovery Body (~74% Left Content + ~26% Right Sidebar on Desktop) */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* LEFT MAIN CONTENT (9 of 12 columns on xl) */}
          <div className="xl:col-span-9 space-y-6 min-w-0">
            {/* Continue Watching (Local Playback History) */}
            {historyItems.length > 0 && (
              <AnimeGridSection
                embedded
                title="Continue Watching"
                subtitle="Resume right where you left off"
                icon={<History className="w-5 h-5 text-[#F01428]" />}
                items={historyItems}
                viewAllLink="/history"
                limit={10}
                loading={false}
              />
            )}

            {/* Latest Episodes (Currently Airing) */}
            <AnimeGridSection
              embedded
              title="Latest Episodes"
              subtitle="Fresh episodes airing this season"
              icon={<PlayCircle className="w-5 h-5 text-[#F01428]" />}
              items={airing}
              viewAllLink="/filter?status=RELEASING&sort=updated"
              limit={15}
              loading={loading.airing}
              showEpisodeInfo={true}
            />

            {/* New on DevilMotion (Recently Added) */}
            <AnimeGridSection
              embedded
              title="New on DevilMotion"
              subtitle="Recently added series to the catalog"
              icon={<Sparkles className="w-5 h-5 text-[#F01428]" />}
              items={recentlyAdded}
              viewAllLink="/filter?sort=recently_added"
              limit={10}
              loading={loading.recentlyAdded}
            />

            {/* Adsterra Native Sponsored Recommendations */}
            <AdsterraNativeBanner title="Sponsored Realm Recommendations" />

            {/* Top Upcoming */}
            <AnimeGridSection
              embedded
              title="Top Upcoming"
              subtitle="Most anticipated premieres arriving soon"
              icon={<Calendar className="w-5 h-5 text-[#F01428]" />}
              items={upcoming}
              viewAllLink="/filter?status=NOT_YET_RELEASED"
              limit={10}
              loading={loading.upcoming}
            />

            {/* Anime Movies */}
            <AnimeGridSection
              embedded
              title="Anime Movies"
              subtitle="Acclaimed feature-length theatrical films"
              icon={<Clapperboard className="w-5 h-5 text-[#F01428]" />}
              items={movies}
              viewAllLink="/movies"
              limit={10}
              loading={loading.movies}
            />

            {/* Top Rated Masterpieces */}
            <AnimeGridSection
              embedded
              title="Top Rated"
              subtitle="Highest scored series by the community"
              icon={<Award className="w-5 h-5 text-[#F01428]" />}
              items={topRated}
              viewAllLink="/filter?sort=rating"
              limit={10}
              loading={loading.topRated}
            />

            {/* Hindi & English Dubbed Spotlights */}
            <AnimeGridSection
              embedded
              title="Hindi Dubbed Collection"
              subtitle="Popular anime featuring Hindi audio streams"
              icon={<Languages className="w-5 h-5 text-[#F01428]" />}
              items={hindiDubbed}
              viewAllLink="/filter?language=HINDI"
              limit={5}
              loading={loading.hindi}
            />

            <AnimeGridSection
              embedded
              title="English Dubbed Collection"
              subtitle="Fan-favorite series with English dub availability"
              icon={<Globe className="w-5 h-5 text-[#F01428]" />}
              items={englishDubbed}
              viewAllLink="/filter?language=DUB"
              limit={5}
              loading={loading.english}
            />

            {/* Weekly Airing Quick Promo Bar */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#13131D] to-[#1A1219] border border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F01428]/15 border border-[#F01428]/30 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-[#F01428]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Estimated Simulcast Schedule</h3>
                  <p className="text-xs text-[#9E9EB2]">Track exact episode release times in your local timezone</p>
                </div>
              </div>
              <Link
                to="/schedule"
                className="px-4 py-2 rounded-xl bg-[#F01428] hover:bg-[#ff2035] text-white text-xs font-bold transition-colors shrink-0"
              >
                View Full Schedule →
              </Link>
            </div>

            {/* Optional Home Community Comments (only rendered when "Show comments at home" is enabled) */}
            {settings.showCommentsAtHome && (
              <section className="p-4 sm:p-5 rounded-2xl bg-[#121218] border border-white/[0.08] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-black text-white font-heading flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#F01428]" />
                    <span>Recent Community Comments</span>
                  </h3>
                  <span className="text-[11px] text-[#8E8EA4]">Public activity feed</span>
                </div>
                {recentComments.length === 0 ? (
                  <p className="text-xs text-[#9E9EB2]">No public comments yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {recentComments.map((c: any) => {
                      const targetHref =
                        c.episodeId && String(c.episodeId).includes(':ep:')
                          ? `/watch/${c.animeId}?ep=${String(c.episodeId).split(':ep:')[1]}#episode-comments`
                          : `/anime/${c.animeId}#anime-comments`;
                      return (
                        <Link
                          key={c.id}
                          to={targetHref}
                          className="p-3 rounded-xl bg-[#161621] hover:bg-[#1C1C2A] border border-white/[0.06] hover:border-[#F01428]/40 transition-colors flex items-start gap-2.5 min-w-0"
                        >
                          <div className="w-8 h-8 rounded-full overflow-hidden bg-[#222232] shrink-0 flex items-center justify-center">
                            {c.avatarUrl ? (
                              <img src={c.avatarUrl} alt={c.displayName} className="w-full h-full object-cover" />
                            ) : (
                              <User className="w-4 h-4 text-[#9E9EB2]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">{c.displayName}</span>
                              <span className="text-[10px] text-[#F01428] shrink-0 font-semibold">
                                {c.episodeId ? `EP ${String(c.episodeId).split(':ep:')[1] || ''}` : `Anime #${c.animeId}`}
                              </span>
                            </div>
                            <p className="text-xs text-[#C4C4D4] line-clamp-2 break-words">{c.content}</p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* RIGHT DISCOVERY SIDEBAR (3 of 12 columns on xl) */}
          <aside className="xl:col-span-3 space-y-6 min-w-0">
            {/* Genres Sidebar Widget */}
            <GenresSidebarWidget />

            {/* Top 10 Ranked Widget with Category Tabs */}
            <Top10SidebarWidget
              trending={trending}
              airing={airing}
              movies={movies}
              completed={completed}
              upcoming={upcoming}
            />

            {/* Adsterra 300x250 Sidebar Showcase */}
            <div className="flex justify-center">
              <AdsterraBanner300x250 />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
