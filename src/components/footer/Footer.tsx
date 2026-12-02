import React from 'react';
import { Link } from 'react-router-dom';
import { Flame, Shield, Tv, Compass } from 'lucide-react';
import { AZ_LETTERS } from '../../constants/animeConstants';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-[#050507] border-t border-white/[0.08] pt-12 pb-12 mt-16 relative overflow-hidden">
      {/* Decorative top red glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-[1px] bg-gradient-to-r from-transparent via-[#F01428]/50 to-transparent" />
      <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-24 bg-[#F01428]/10 blur-3xl pointer-events-none rounded-full" />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* A-Z Quick Jump Directory Bar */}
        <div className="pb-8 mb-10 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <span className="text-sm font-black text-white font-heading tracking-wide">A-Z LIST</span>
            <span className="text-xs text-[#646478]">|</span>
            <span className="text-xs text-[#9E9EB2]">
              Searching anime order by alphabet name A to Z.
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AZ_LETTERS.map(letter => (
              <Link
                key={letter}
                to={letter === 'All' ? '/filter' : `/filter?az=${encodeURIComponent(letter)}`}
                className="px-2.5 py-1 rounded-lg bg-[#14141C] hover:bg-[#F01428] text-xs font-bold text-[#C8C8D8] hover:text-white border border-white/[0.06] transition-colors"
              >
                {letter}
              </Link>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/[0.08]">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" className="inline-block">
              <img
                src="/logo_cropped.png"
                alt="DevilMotion"
                className="h-8 w-auto drop-shadow-[0_0_15px_rgba(240,20,40,0.4)]"
              />
            </Link>
            <p className="text-sm text-[#9E9EB2] leading-relaxed max-w-sm">
              DevilMotion is a premier next-generation anime entertainment platform engineered for ultra-high-definition streaming, weekly schedule tracking, and fast discovery.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                to="/filter"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14141C] hover:bg-[#F01428] text-xs font-bold text-[#E0E0EC] hover:text-white border border-white/10 transition-colors"
              >
                Advanced Filter
              </Link>
              <Link
                to="/schedule"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14141C] hover:bg-[#F01428] text-xs font-bold text-[#E0E0EC] hover:text-white border border-white/10 transition-colors"
              >
                Airing Schedule
              </Link>
            </div>
          </div>

          {/* Column 2: Explore */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-4 font-heading flex items-center gap-1.5">
              <Tv className="w-3.5 h-3.5 text-[#F01428]" /> Explore
            </h4>
            <ul className="space-y-2.5 text-sm text-[#9E9EB2]">
              <li>
                <Link to="/filter" className="hover:text-white transition-colors">
                  Advanced Filter
                </Link>
              </li>
              <li>
                <Link to="/movies" className="hover:text-white transition-colors">
                  Anime Movies
                </Link>
              </li>
              <li>
                <Link to="/genres" className="hover:text-white transition-colors">
                  Browse Genres
                </Link>
              </li>
              <li>
                <Link to="/schedule" className="hover:text-white transition-colors">
                  Release Schedule
                </Link>
              </li>
              <li>
                <Link to="/watchlist" className="hover:text-white transition-colors">
                  My Watchlist
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Popular Genres */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-4 font-heading flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#F01428]" /> Popular Genres
            </h4>
            <ul className="space-y-2.5 text-sm text-[#9E9EB2]">
              <li>
                <Link to="/filter?genres=Action,Supernatural" className="hover:text-white transition-colors">
                  Action &amp; Supernatural
                </Link>
              </li>
              <li>
                <Link to="/filter?genres=Isekai,Fantasy" className="hover:text-white transition-colors">
                  Isekai &amp; Fantasy
                </Link>
              </li>
              <li>
                <Link to="/filter?genres=Sci-Fi" className="hover:text-white transition-colors">
                  Sci-Fi &amp; Mecha
                </Link>
              </li>
              <li>
                <Link to="/filter?genres=Romance,Drama" className="hover:text-white transition-colors">
                  Romance &amp; Drama
                </Link>
              </li>
              <li>
                <Link to="/filter?genres=Shounen,Sports" className="hover:text-white transition-colors">
                  Shounen &amp; Sports
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Collections & Info (All functional links — zero dead buttons) */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-4 font-heading flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[#F01428]" /> Collections
            </h4>
            <ul className="space-y-2.5 text-sm text-[#9E9EB2]">
              <li>
                <Link to="/filter?sort=trending" className="hover:text-white transition-colors">
                  Top Trending
                </Link>
              </li>
              <li>
                <Link to="/filter?sort=popularity" className="hover:text-white transition-colors">
                  Most Popular
                </Link>
              </li>
              <li>
                <Link to="/filter?sort=favorites" className="hover:text-white transition-colors">
                  Most Favorite
                </Link>
              </li>
              <li>
                <Link to="/filter?status=NOT_YET_RELEASED" className="hover:text-white transition-colors">
                  Top Upcoming
                </Link>
              </li>
              <li>
                <Link to="/search" className="hover:text-white transition-colors">
                  Search Archives
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright & DMCA notice */}
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#646478]">
          <p className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#F01428]" />
            <span>© 2026 DevilMotion Entertainment. All rights reserved.</span>
          </p>
          <p className="text-center md:text-right max-w-xl text-[11px] text-[#555566]">
            Disclaimer: DevilMotion does not host any media files on its servers. All video contents are linked through authorized third-party non-affiliated providers.
          </p>
        </div>
      </div>
    </footer>
  );
};
