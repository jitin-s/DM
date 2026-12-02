import React, { useState, memo } from 'react';
import { Link } from 'react-router-dom';
import { Tag, ChevronDown, ChevronUp } from 'lucide-react';
import { ALL_ANIME_GENRES } from '../../constants/animeConstants';

const GenresSidebarWidgetComponent: React.FC = () => {
  const [expanded, setExpanded] = useState(false);

  const visibleGenres = expanded ? ALL_ANIME_GENRES : ALL_ANIME_GENRES.slice(0, 21);

  return (
    <div className="bg-[#111118] border border-white/[0.07] rounded-2xl p-4 shadow-lg shadow-black/30">
      <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/[0.07]">
        <h3 className="text-base font-extrabold text-white font-heading flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#F01428]" />
          <span>Genres</span>
        </h3>
        <Link to="/genres" className="text-[11px] font-bold text-[#F01428] hover:underline">
          All →
        </Link>
      </div>

      {/* 3-Column Compact Color-Coded Genre Grid */}
      <div className="grid grid-cols-3 gap-1.5">
        {visibleGenres.map(g => (
          <Link
            key={g.name}
            to={`/filter?genres=${encodeURIComponent(g.name)}`}
            title={`Browse ${g.name} anime`}
            className="px-2 py-1.5 rounded-lg bg-[#171722] hover:bg-[#212130] text-[11px] font-semibold truncate transition-colors border border-white/[0.04] hover:border-white/15"
            style={{ color: g.color }}
          >
            {g.name}
          </Link>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setExpanded(prev => !prev)}
        className="w-full mt-3 py-2 rounded-xl bg-[#1A1A25] hover:bg-[#232332] text-xs font-bold text-[#C8C8D8] hover:text-white border border-white/[0.06] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <span>{expanded ? 'Show less' : `Show more (${ALL_ANIME_GENRES.length})`}</span>
        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};

export const GenresSidebarWidget = memo(GenresSidebarWidgetComponent);
