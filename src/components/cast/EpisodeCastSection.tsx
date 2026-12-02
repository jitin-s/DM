import React, { useEffect, useState, useRef } from 'react';
import { Tv, Users, Mic, Info, CheckCircle2, User, Calendar } from 'lucide-react';
import { api } from '../../services/api';
import { AnimeCharacter, EpisodeCastResponse } from '../../types/anime';
import { CastModalTarget } from './CastProfileModal';

interface EpisodeCastSectionProps {
  animeId: string;
  episodeNumber: number;
  episodeTitle?: string | null;
  onSelectTarget: (target: CastModalTarget) => void;
}

export const EpisodeCastSection: React.FC<EpisodeCastSectionProps> = ({
  animeId,
  episodeNumber,
  episodeTitle,
  onSelectTarget,
}) => {
  const [episodeData, setEpisodeData] = useState<EpisodeCastResponse | null>(null);
  const [epLoading, setEpLoading] = useState(true);
  const [generalCast, setGeneralCast] = useState<AnimeCharacter[]>([]);
  const [generalLoading, setGeneralLoading] = useState(true);
  const [showAllGeneral, setShowAllGeneral] = useState(false);
  const epReqRef = useRef(0);

  // 1. Fetch verified episode-specific cast independently on episode change (never blocks player)
  useEffect(() => {
    if (!animeId) return;
    const reqId = ++epReqRef.current;
    setEpLoading(true);
    api
      .getEpisodeCast(animeId, episodeNumber)
      .then(res => {
        if (reqId !== epReqRef.current) return;
        setEpisodeData(res);
      })
      .finally(() => {
        if (reqId === epReqRef.current) setEpLoading(false);
      });
  }, [animeId, episodeNumber]);

  // 2. Fetch general series cast independently (cached across episodes)
  useEffect(() => {
    if (!animeId) return;
    let active = true;
    setGeneralLoading(true);
    api
      .getAnimeCast(animeId, 1, 16)
      .then(res => {
        if (!active) return;
        setGeneralCast(res.characters || []);
      })
      .finally(() => {
        if (active) setGeneralLoading(false);
      });
    return () => {
      active = false;
    };
  }, [animeId]);

  const epCast = episodeData?.episodeCast || [];
  const hasVerifiedEpisodeCast = Boolean(episodeData?.episodeCastAvailable && epCast.length > 0);
  const resolvedTitle = episodeData?.episodeInfo?.title || episodeTitle;
  const synopsis = episodeData?.episodeInfo?.synopsis;

  const displayedGeneral = showAllGeneral ? generalCast : generalCast.slice(0, 8);

  return (
    <div className="space-y-6 mt-8">
      {/* 1. Episode Information + Verified Episode Cast */}
      <section className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 sm:p-5 space-y-4 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Tv className="w-4 h-4 text-[#F01428]" />
              <h3 className="text-base sm:text-lg font-black text-white font-heading">
                Episode Cast — Episode {episodeNumber}
              </h3>
              {hasVerifiedEpisodeCast && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                  <CheckCircle2 className="w-3 h-3" /> Verified Episode Credits
                </span>
              )}
            </div>
            {resolvedTitle && (
              <p className="text-xs text-[#C4C4D4] font-medium">
                {resolvedTitle}
                {episodeData?.episodeInfo?.airDate ? ` • Aired ${episodeData.episodeInfo.airDate}` : ''}
              </p>
            )}
          </div>

          {episodeData?.episodeInfo?.airDate && !resolvedTitle && (
            <span className="inline-flex items-center gap-1 text-xs text-[#9E9EB2]">
              <Calendar className="w-3.5 h-3.5 text-[#F01428]" /> {episodeData.episodeInfo.airDate}
            </span>
          )}
        </div>

        {/* Episode Synopsis if verified & available */}
        {synopsis && (
          <p className="text-xs sm:text-sm text-[#B8B8CC] leading-relaxed bg-[#16161F] rounded-xl p-3 border border-white/[0.05]">
            {synopsis}
          </p>
        )}

        {/* Episode Cast Grid or Honest Unavailable State */}
        {epLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 animate-pulse">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-20 rounded-xl bg-[#181822] border border-white/[0.05]" />
            ))}
          </div>
        ) : hasVerifiedEpisodeCast ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {epCast.map(member => (
              <div
                key={member.id}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#16161F] border border-white/[0.06] hover:border-white/20 transition-colors"
              >
                {/* Character Side */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={!member.characterId}
                    onClick={() =>
                      member.characterId &&
                      onSelectTarget({
                        type: 'character',
                        id: member.characterId,
                        contextAnimeId: animeId,
                        previewName: member.characterName,
                        previewImage: member.characterImage,
                      })
                    }
                    className={`w-11 h-14 rounded-lg overflow-hidden bg-black/50 shrink-0 ${
                      member.characterId ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {member.characterImage ? (
                      <img
                        src={member.characterImage}
                        alt={member.characterName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#646478]">
                        <User className="w-4 h-4" />
                      </div>
                    )}
                  </button>
                  <div className="min-w-0">
                    <button
                      type="button"
                      disabled={!member.characterId}
                      onClick={() =>
                        member.characterId &&
                        onSelectTarget({
                          type: 'character',
                          id: member.characterId,
                          contextAnimeId: animeId,
                          previewName: member.characterName,
                          previewImage: member.characterImage,
                        })
                      }
                      className={`text-left block w-full ${
                        member.characterId ? 'cursor-pointer hover:text-[#FF4D61]' : 'cursor-default'
                      }`}
                    >
                      <p className="text-xs font-bold text-white truncate">{member.characterName}</p>
                    </button>
                    <p className="text-[10px] text-[#9E9EB2] truncate">{member.role}</p>
                  </div>
                </div>

                {/* Voice Actor Side */}
                <div className="flex items-center gap-2 text-right shrink-0 max-w-[46%]">
                  <div className="min-w-0">
                    <button
                      type="button"
                      disabled={!member.voiceActorId}
                      onClick={() =>
                        member.voiceActorId &&
                        onSelectTarget({
                          type: 'va',
                          id: member.voiceActorId,
                          contextAnimeId: animeId,
                          previewName: member.voiceActorName,
                          previewImage: member.voiceActorImage,
                        })
                      }
                      className={`text-right block w-full ${
                        member.voiceActorId ? 'cursor-pointer hover:text-[#FF4D61]' : 'cursor-default'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#E8E8F2] truncate">{member.voiceActorName}</p>
                    </button>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#F01428]">
                      <Mic className="w-2.5 h-2.5" /> {member.voiceLanguage}
                    </span>
                  </div>
                  <div className="w-9 h-12 rounded-lg overflow-hidden bg-black/50 shrink-0">
                    {member.voiceActorImage ? (
                      <img
                        src={member.voiceActorImage}
                        alt={member.voiceActorName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#646478]">
                        <Mic className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#16161F] border border-white/[0.06] text-xs text-[#9E9EB2]">
            <Info className="w-4 h-4 text-[#F01428] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">
                Episode-specific credits unavailable for Episode {episodeNumber}
              </p>
              <p className="mt-0.5 text-[#9E9EB2]">
                Verified per-episode cast listings are not reported for this episode. Refer to the general series voice cast below.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 2. Separate General Series Cast Block (Properly Labeled, Never Mixed Into Episode Cast) */}
      <section className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 sm:p-5 space-y-4 shadow-lg">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#F01428]" />
            <h3 className="text-sm sm:text-base font-bold text-white font-heading">
              Anime Cast (General Series Cast)
            </h3>
          </div>
          {generalCast.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllGeneral(s => !s)}
              className="text-xs font-semibold text-[#F01428] hover:text-white transition-colors cursor-pointer"
            >
              {showAllGeneral ? 'Show Less' : `View All (${generalCast.length})`}
            </button>
          )}
        </div>

        {generalLoading && generalCast.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-20 rounded-xl bg-[#181822]" />
            ))}
          </div>
        ) : generalCast.length === 0 ? (
          <p className="text-xs text-[#9E9EB2]">General cast metadata unavailable for this title.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {displayedGeneral.map(c => (
              <div
                key={c.id || c.name}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#16161F] border border-white/[0.05] hover:border-white/15 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() =>
                      c.id &&
                      onSelectTarget({
                        type: 'character',
                        id: c.id,
                        contextAnimeId: animeId,
                        previewName: c.name,
                        previewImage: c.image,
                      })
                    }
                    className="w-10 h-13 rounded-lg overflow-hidden bg-black/50 shrink-0 cursor-pointer"
                  >
                    {c.image ? (
                      <img src={c.image} alt={c.name} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#646478]">
                        <User className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </button>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        c.id &&
                        onSelectTarget({
                          type: 'character',
                          id: c.id,
                          contextAnimeId: animeId,
                          previewName: c.name,
                          previewImage: c.image,
                        })
                      }
                      className="text-left block w-full cursor-pointer"
                    >
                      <p className="text-xs font-bold text-white hover:text-[#FF4D61] truncate transition-colors">
                        {c.name}
                      </p>
                    </button>
                    <span className="text-[10px] text-[#9E9EB2] uppercase font-semibold">{c.role}</span>
                  </div>
                </div>

                {c.voiceActor?.name && (
                  <button
                    type="button"
                    onClick={() =>
                      c.voiceActor.id &&
                      onSelectTarget({
                        type: 'va',
                        id: c.voiceActor.id,
                        contextAnimeId: animeId,
                        previewName: c.voiceActor.name || '',
                        previewImage: c.voiceActor.image,
                      })
                    }
                    className={`text-right min-w-0 max-w-[44%] ${
                      c.voiceActor.id ? 'cursor-pointer group' : 'cursor-default'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#D4D4E4] group-hover:text-[#FF4D61] truncate transition-colors">
                      {c.voiceActor.name}
                    </p>
                    <span className="text-[9px] font-bold text-[#F01428]">
                      {c.voiceActor.language || 'Japanese'}
                    </span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
