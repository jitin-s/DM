import React, { useEffect, useState, useMemo } from 'react';
import { Users, ChevronDown, ChevronUp, Mic, Globe2, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { AnimeCharacter, AnimeCharacterVoiceActor } from '../../types/anime';
import { CastModalTarget } from './CastProfileModal';

interface CharactersAndCastSectionProps {
  animeId: string;
  initialCharacters?: AnimeCharacter[];
  onSelectTarget: (target: CastModalTarget) => void;
  showHeading?: boolean;
}

function stripSnippet(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\[Spoiler:[\s\S]*?\]/g, '')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export const CharactersAndCastSection: React.FC<CharactersAndCastSectionProps> = ({
  animeId,
  initialCharacters = [],
  onSelectTarget,
  showHeading = true,
}) => {
  const [characters, setCharacters] = useState<AnimeCharacter[]>(initialCharacters);
  const [availableLanguages, setAvailableLanguages] = useState<string[]>(['Japanese']);
  const [selectedLang, setSelectedLang] = useState<string>('Japanese');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'Main' | 'Supporting'>('ALL');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(initialCharacters.length);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [expandedAll, setExpandedAll] = useState(false);

  // Load initial page of rich multi-language cast independently (non-blocking)
  useEffect(() => {
    if (!animeId) return;
    let active = true;
    setIsLoading(true);
    setPage(1);
    setExpandedAll(false);

    api
      .getAnimeCast(animeId, 1, 18)
      .then(res => {
        if (!active) return;
        if (res.characters.length > 0) {
          setCharacters(res.characters);
          setTotalCount(res.pageInfo.total || res.characters.length);
          setHasNextPage(Boolean(res.pageInfo.hasNextPage));
          if (res.availableLanguages.length > 0) {
            setAvailableLanguages(res.availableLanguages);
            if (!res.availableLanguages.includes('Japanese')) {
              setSelectedLang(res.availableLanguages[0]);
            } else {
              setSelectedLang('Japanese');
            }
          }
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [animeId]);

  const handleLoadMore = async () => {
    if (!animeId || isLoadingMore) return;
    if (!expandedAll && characters.length > 10 && page === 1) {
      setExpandedAll(true);
      if (!hasNextPage) return;
    }
    if (!hasNextPage) {
      setExpandedAll(true);
      return;
    }

    const nextPage = page + 1;
    setIsLoadingMore(true);
    try {
      const res = await api.getAnimeCast(animeId, nextPage, 24);
      setCharacters(prev => {
        const seen = new Set(prev.map(c => c.id || c.name));
        const merged = [...prev];
        for (const item of res.characters) {
          const key = item.id || item.name;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(item);
          }
        }
        return merged;
      });
      setPage(nextPage);
      setHasNextPage(Boolean(res.pageInfo.hasNextPage));
      setExpandedAll(true);
      if (res.availableLanguages.length > 0) {
        setAvailableLanguages(prev => Array.from(new Set([...prev, ...res.availableLanguages])));
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const filteredCharacters = useMemo(() => {
    let list = characters;
    if (roleFilter !== 'ALL') {
      list = list.filter(c => c.role?.toLowerCase() === roleFilter.toLowerCase());
    }
    return expandedAll ? list : list.slice(0, 10);
  }, [characters, roleFilter, expandedAll]);

  return (
    <section id="characters-voice-cast" className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {showHeading ? (
          <div className="flex items-center gap-2.5">
            <div className="w-1.5 h-6 bg-[#F01428] rounded-full shadow-[0_0_10px_#F01428]" />
            <h2 className="text-xl sm:text-2xl font-black text-white font-heading flex items-center gap-2">
              <Users className="w-5 h-5 text-[#F01428]" />
              <span>Characters &amp; Voice Cast</span>
            </h2>
            {totalCount > 0 && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[#C4C4D4]">
                {totalCount}
              </span>
            )}
          </div>
        ) : (
          <div className="text-xs text-[#9E9EB2]">
            Showing verified characters and multi-language voice cast
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Role filter pills */}
          <div className="flex p-0.5 rounded-lg bg-[#15151C] border border-white/10">
            {(['ALL', 'Main', 'Supporting'] as const).map(r => (
              <button
                key={r}
                onClick={() => setRoleFilter(r)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  roleFilter === r
                    ? 'bg-[#F01428] text-white'
                    : 'text-[#9E9EB2] hover:text-white'
                }`}
              >
                {r === 'ALL' ? 'All Roles' : r}
              </button>
            ))}
          </div>

          {/* Language selector */}
          {availableLanguages.length > 0 && (
            <div className="flex items-center gap-1.5 bg-[#15151C] border border-white/10 rounded-lg px-2.5 py-1">
              <Globe2 className="w-3.5 h-3.5 text-[#F01428]" />
              <select
                value={selectedLang}
                onChange={e => setSelectedLang(e.target.value)}
                aria-label="Primary Voice Actor Language"
                className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
              >
                {availableLanguages.map(lang => (
                  <option key={lang} value={lang} className="bg-[#121218] text-white">
                    {lang} VA
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Loading Skeletons */}
      {isLoading && characters.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl bg-[#121218] border border-white/[0.06] flex items-center justify-between p-3 gap-4"
            >
              <div className="flex items-center gap-3 flex-1">
                <div className="w-16 h-22 rounded-lg bg-[#1B1B25]" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-2/3 bg-[#1B1B25] rounded" />
                  <div className="h-3 w-1/3 bg-[#1B1B25] rounded" />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="space-y-2 text-right">
                  <div className="h-3.5 w-24 bg-[#1B1B25] rounded" />
                  <div className="h-3 w-16 bg-[#1B1B25] rounded ml-auto" />
                </div>
                <div className="w-14 h-20 rounded-lg bg-[#1B1B25]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredCharacters.length === 0 ? (
        <div className="py-10 px-4 rounded-2xl bg-[#121218] border border-white/[0.06] text-center text-sm text-[#9E9EB2]">
          Verified character and voice cast data is not listed for this filter or title yet.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredCharacters.map(c => {
              const allVas: AnimeCharacterVoiceActor[] =
                c.voiceActors && c.voiceActors.length > 0
                  ? c.voiceActors
                  : c.voiceActor?.name
                  ? [c.voiceActor]
                  : [];

              const primaryVa =
                allVas.find(v => v.language === selectedLang) ||
                allVas.find(v => v.language === 'Japanese') ||
                allVas[0] ||
                null;

              const otherVas = allVas.filter(
                v => !primaryVa || v.id !== primaryVa.id || v.language !== primaryVa.language
              );

              const descSnippet = stripSnippet(c.description);

              return (
                <div
                  key={c.id || c.name}
                  className="rounded-xl bg-[#121218] border border-white/[0.07] hover:border-white/20 transition-all p-3 flex flex-col gap-2.5"
                >
                  <div className="flex items-stretch justify-between gap-3">
                    {/* Left: Character */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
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
                        className="w-14 sm:w-16 aspect-[3/4] rounded-lg overflow-hidden bg-[#1B1B25] border border-white/10 shrink-0 cursor-pointer group"
                      >
                        {c.image ? (
                          <img
                            src={c.image}
                            alt={c.name}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-[#646478]">
                            No img
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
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
                          className="text-left block w-full cursor-pointer group"
                        >
                          <p className="text-xs sm:text-sm font-bold text-white group-hover:text-[#FF4D61] truncate transition-colors">
                            {c.name}
                          </p>
                        </button>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              c.role === 'Main'
                                ? 'bg-[#F01428]/15 text-[#FF6B7B] border-[#F01428]/30'
                                : 'bg-white/[0.06] text-[#9E9EB2] border-white/10'
                            }`}
                          >
                            {c.role || 'Supporting'}
                          </span>
                          {c.nativeName && (
                            <span className="text-[10px] text-[#707085] truncate max-w-[110px]">
                              {c.nativeName}
                            </span>
                          )}
                        </div>
                        {descSnippet && (
                          <p className="text-[11px] text-[#9E9EB2] line-clamp-2 leading-snug">
                            {descSnippet}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: Primary Voice Actor */}
                    {primaryVa?.name ? (
                      <div className="flex items-center gap-2.5 text-right shrink-0 max-w-[44%]">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              primaryVa.id &&
                              onSelectTarget({
                                type: 'va',
                                id: primaryVa.id,
                                contextAnimeId: animeId,
                                previewName: primaryVa.name || '',
                                previewImage: primaryVa.image,
                              })
                            }
                            className={`text-right block w-full ${
                              primaryVa.id ? 'cursor-pointer hover:text-[#FF4D61]' : ''
                            } transition-colors`}
                          >
                            <p className="text-xs sm:text-sm font-semibold text-[#E8E8F2] hover:text-[#FF4D61] truncate">
                              {primaryVa.name}
                            </p>
                          </button>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#F01428] mt-0.5">
                            <Mic className="w-2.5 h-2.5" />
                            {primaryVa.language || 'Japanese'}
                          </span>
                          {primaryVa.dubGroup && (
                            <p className="text-[9px] text-[#707085] truncate">{primaryVa.dubGroup}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            primaryVa.id &&
                            onSelectTarget({
                              type: 'va',
                              id: primaryVa.id,
                              contextAnimeId: animeId,
                              previewName: primaryVa.name || '',
                              previewImage: primaryVa.image,
                            })
                          }
                          className={`w-12 sm:w-14 aspect-[3/4] rounded-lg overflow-hidden bg-[#1B1B25] border border-white/10 shrink-0 ${
                            primaryVa.id ? 'cursor-pointer group' : ''
                          }`}
                        >
                          {primaryVa.image ? (
                            <img
                              src={primaryVa.image}
                              alt={primaryVa.name}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#646478]">
                              <Mic className="w-4 h-4" />
                            </div>
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center text-right text-[11px] text-[#646478] shrink-0">
                        Voice actor TBA
                      </div>
                    )}
                  </div>

                  {/* Other Available Dub Language Voice Actors */}
                  {otherVas.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.05] flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-[#707085] mr-0.5">Other Cast:</span>
                      {otherVas.slice(0, 5).map((va, idx) => (
                        <button
                          key={`${va.id}-${va.language}-${idx}`}
                          type="button"
                          onClick={() =>
                            va.id &&
                            onSelectTarget({
                              type: 'va',
                              id: va.id,
                              contextAnimeId: animeId,
                              previewName: va.name || '',
                              previewImage: va.image,
                            })
                          }
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-[#181822] hover:bg-[#F01428]/15 border border-white/[0.06] hover:border-[#F01428]/40 text-[#C4C4D4] hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="font-bold text-[#F01428]">{va.language}</span>
                          <span>•</span>
                          <span className="truncate max-w-[120px]">{va.name}</span>
                        </button>
                      ))}
                      {otherVas.length > 5 && (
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
                          className="text-[10px] font-semibold text-[#9E9EB2] hover:text-white px-1.5 py-0.5 cursor-pointer"
                        >
                          +{otherVas.length - 5} more
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* View All Cast / Load More Controls */}
          {(hasNextPage || characters.length > 10) && (
            <div className="flex items-center justify-center gap-3 pt-2">
              {(!expandedAll || hasNextPage) && (
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={isLoadingMore}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#181822] hover:bg-[#222230] border border-white/10 hover:border-[#F01428]/40 text-xs font-bold text-white transition-all cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F01428]" /> Loading Cast...
                    </>
                  ) : !expandedAll ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 text-[#F01428]" /> View All Cast ({totalCount > characters.length ? totalCount : characters.length})
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 text-[#F01428]" /> Load More Cast ({characters.length} of {totalCount})
                    </>
                  )}
                </button>
              )}
              {expandedAll && characters.length > 10 && (
                <button
                  type="button"
                  onClick={() => setExpandedAll(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-semibold text-[#C4C4D4] hover:text-white transition-colors cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" /> Show Compact
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
