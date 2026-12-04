import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  ArrowLeft,
  User,
  Mic,
  Heart,
  Calendar,
  MapPin,
  Droplets,
  Film,
  Users,
  Eye,
  ExternalLink,
} from 'lucide-react';
import { api } from '../../services/api';
import { CharacterDetailsProfile, VoiceActorDetailsProfile } from '../../types/anime';

export interface CastModalTarget {
  type: 'character' | 'va';
  id: string;
  contextAnimeId?: string;
  previewName?: string;
  previewImage?: string | null;
  previewSub?: string | null;
}

interface CastProfileModalProps {
  initialTarget: CastModalTarget | null;
  onClose: () => void;
}

function renderDescription(text: string | null, revealSpoilers: boolean) {
  if (!text) {
    return <p className="text-sm text-[#9E9EB2] italic">No biography available for this profile.</p>;
  }

  // Strip raw markdown links `[Label](url)` cleanly to readable text while preserving paragraphs
  const formatted = text
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1');

  const blocks = formatted.split(/\n{2,}/).filter(Boolean);

  return (
    <div className="space-y-2.5 text-sm text-[#D4D4E4] leading-relaxed">
      {blocks.map((block, idx) => {
        if (!revealSpoilers && block.includes('[Spoiler:')) {
          const cleanBlock = block.replace(/\[Spoiler:[\s\S]*?\]/g, '[Spoiler hidden — click "Reveal Spoilers"]');
          return <p key={idx}>{cleanBlock}</p>;
        }
        return (
          <p key={idx}>
            {block.replace(/\[Spoiler:\s*([\s\S]*?)\]/g, '$1')}
          </p>
        );
      })}
    </div>
  );
}

export const CastProfileModal: React.FC<CastProfileModalProps> = ({ initialTarget, onClose }) => {
  const [stack, setStack] = useState<CastModalTarget[]>([]);
  const [character, setCharacter] = useState<CharacterDetailsProfile | null>(null);
  const [voiceActor, setVoiceActor] = useState<VoiceActorDetailsProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [revealSpoilers, setRevealSpoilers] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (initialTarget) {
      setStack([initialTarget]);
      setRevealSpoilers(false);
    } else {
      setStack([]);
    }
  }, [initialTarget]);

  const current = stack[stack.length - 1] || null;

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, onClose]);

  useEffect(() => {
    if (!current) return;
    let active = true;
    setLoading(true);
    setError(false);

    if (current.type === 'character') {
      setVoiceActor(null);
      api
        .getCharacterDetails(current.id)
        .then(res => {
          if (!active) return;
          if (res) setCharacter(res);
          else setError(true);
        })
        .catch(() => {
          if (active) setError(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setCharacter(null);
      api
        .getVoiceActorDetails(current.id, current.contextAnimeId)
        .then(res => {
          if (!active) return;
          if (res) setVoiceActor(res);
          else setError(true);
        })
        .catch(() => {
          if (active) setError(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [current]);

  if (!current) return null;

  const pushTarget = (target: CastModalTarget) => {
    if (!target.id) return;
    setRevealSpoilers(false);
    setStack(prev => [...prev, target]);
  };

  const popTarget = () => {
    setRevealSpoilers(false);
    setStack(prev => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const hasSpoilers =
    (character?.description && character.description.includes('[Spoiler:')) ||
    (character?.spoilerNames && character.spoilerNames.length > 0);

  return (
    <div
      className="fixed inset-0 z-[2147483645] flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#0F0F15] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-[#15151E] border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {stack.length > 1 && (
              <button
                onClick={popTarget}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-colors cursor-pointer"
                title="Go Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F01428]/15 text-[#FF4D61] border border-[#F01428]/30 text-[11px] font-bold uppercase tracking-wider shrink-0">
              {current.type === 'character' ? (
                <>
                  <User className="w-3.5 h-3.5" /> Character Profile
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" /> Voice Actor Profile
                </>
              )}
            </span>
            <h3 className="text-sm sm:text-base font-bold text-white truncate font-heading">
              {current.type === 'character'
                ? character?.name || current.previewName || 'Character Details'
                : voiceActor?.name || current.previewName || 'Voice Actor Details'}
            </h3>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 custom-scrollbar">
          {loading ? (
            <div className="space-y-6 animate-pulse">
              <div className="flex flex-col sm:flex-row gap-5">
                <div className="w-36 sm:w-44 aspect-[2/3] rounded-xl bg-[#181822] mx-auto sm:mx-0 shrink-0" />
                <div className="flex-1 space-y-3">
                  <div className="h-6 w-2/3 bg-[#181822] rounded" />
                  <div className="h-4 w-1/3 bg-[#181822] rounded" />
                  <div className="h-24 w-full bg-[#181822] rounded" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-20 rounded-xl bg-[#181822]" />
                ))}
              </div>
            </div>
          ) : error ? (
            <div className="text-center py-14 space-y-2">
              <p className="text-sm font-semibold text-white">Profile details are unavailable</p>
              <p className="text-xs text-[#9E9EB2]">
                Verified extended metadata could not be loaded for this entry right now.
              </p>
            </div>
          ) : current.type === 'character' && character ? (
            <>
              {/* Character Header */}
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <div className="w-36 sm:w-44 aspect-[2/3] rounded-xl overflow-hidden bg-[#181822] border border-white/10 shrink-0 mx-auto sm:mx-0 shadow-xl">
                  {character.image ? (
                    <img src={character.image} alt={character.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#646478]">
                      <User className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    {character.nativeName && (
                      <p className="text-xs font-semibold text-[#F01428] tracking-wide">{character.nativeName}</p>
                    )}
                    <h2 className="text-xl sm:text-2xl font-black text-white font-heading">{character.name}</h2>
                  </div>

                  {/* Alternative names */}
                  {character.alternativeNames.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#9E9EB2] mr-1">Aliases:</span>
                      {character.alternativeNames.slice(0, 8).map(alt => (
                        <span
                          key={alt}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08] text-[#D4D4E4]"
                        >
                          {alt}
                        </span>
                      ))}
                      {revealSpoilers &&
                        character.spoilerNames.map(sp => (
                          <span
                            key={sp}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300"
                          >
                            {sp}
                          </span>
                        ))}
                    </div>
                  )}

                  {/* Quick Bio Attributes */}
                  <div className="flex flex-wrap gap-2 text-xs">
                    {character.gender && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4]">
                        Gender: <strong className="text-white">{character.gender}</strong>
                      </span>
                    )}
                    {character.age && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4]">
                        Age: <strong className="text-white">{character.age}</strong>
                      </span>
                    )}
                    {character.dateOfBirth && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4] inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#F01428]" /> {character.dateOfBirth}
                      </span>
                    )}
                    {character.bloodType && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4] inline-flex items-center gap-1">
                        <Droplets className="w-3 h-3 text-[#F01428]" /> {character.bloodType}
                      </span>
                    )}
                    {typeof character.favourites === 'number' && character.favourites > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-pink-300 inline-flex items-center gap-1">
                        <Heart className="w-3 h-3 fill-pink-400 text-pink-400" /> {character.favourites.toLocaleString()}
                      </span>
                    )}
                  </div>

                  {/* Description */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#9E9EB2]">Biography</span>
                      {hasSpoilers && (
                        <button
                          onClick={() => setRevealSpoilers(s => !s)}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" /> {revealSpoilers ? 'Hide Spoilers' : 'Reveal Spoilers'}
                        </button>
                      )}
                    </div>
                    {renderDescription(character.description, revealSpoilers)}
                  </div>
                </div>
              </div>

              {/* Voice Actors Section */}
              {character.voiceActors.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <h4 className="text-sm font-bold text-white font-heading flex items-center gap-2">
                    <Mic className="w-4 h-4 text-[#F01428]" />
                    Voice Actors ({character.voiceActors.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {character.voiceActors.map((va, idx) => (
                      <button
                        key={`${va.id}-${va.language}-${idx}`}
                        onClick={() =>
                          va.id &&
                          pushTarget({
                            type: 'va',
                            id: va.id,
                            contextAnimeId: current.contextAnimeId,
                            previewName: va.name || '',
                            previewImage: va.image,
                          })
                        }
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#15151E] hover:bg-[#1C1C28] border border-white/[0.06] hover:border-[#F01428]/40 text-left transition-all cursor-pointer group"
                      >
                        <div className="w-10 h-12 rounded-lg overflow-hidden bg-black/50 shrink-0">
                          {va.image ? (
                            <img src={va.image} alt={va.name || 'VA'} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#646478]">
                              <Mic className="w-4 h-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white group-hover:text-[#FF4D61] truncate transition-colors">
                            {va.name}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F01428]/15 text-[#FF6B7B] font-bold">
                              {va.language || 'Japanese'}
                            </span>
                            {va.roleNotes && (
                              <span className="text-[10px] text-[#9E9EB2] truncate">{va.roleNotes}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Character Relationships (strictly from AniList-linked entities) */}
              {character.relationships.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <h4 className="text-sm font-bold text-white font-heading flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#F01428]" />
                    Related Characters
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {character.relationships.map(rel => (
                      <button
                        key={rel.characterId}
                        onClick={() =>
                          pushTarget({
                            type: 'character',
                            id: rel.characterId,
                            contextAnimeId: current.contextAnimeId,
                            previewName: rel.name,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-[#15151E] hover:bg-[#1E1E2B] border border-white/[0.08] hover:border-[#F01428]/40 text-xs transition-all cursor-pointer flex items-center gap-2"
                      >
                        <span className="font-semibold text-white">{rel.name}</span>
                        {rel.relationNote !== 'Referenced Character' && (
                          <span className="text-[10px] text-[#9E9EB2]">({rel.relationNote})</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Anime Appearances */}
              {character.animeAppearances.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <h4 className="text-sm font-bold text-white font-heading flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#F01428]" />
                    Anime Appearances ({character.animeAppearances.length})
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {character.animeAppearances.map(app => (
                      <Link
                        key={app.id}
                        to={`/anime/${app.id}`}
                        onClick={onClose}
                        className="flex gap-2.5 p-2 rounded-xl bg-[#15151E] hover:bg-[#1C1C28] border border-white/[0.06] hover:border-[#F01428]/40 transition-all group"
                      >
                        <div className="w-12 aspect-[2/3] rounded-lg overflow-hidden bg-black/50 shrink-0">
                          {app.coverImage && (
                            <img src={app.coverImage} alt={app.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col justify-between">
                          <p className="text-xs font-bold text-white group-hover:text-[#FF4D61] line-clamp-2 transition-colors">
                            {app.title}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-[#9E9EB2]">
                            <span>{app.characterRole}</span>
                            {app.year && <span>{app.year}</span>}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : current.type === 'va' && voiceActor ? (
            <>
              {/* Voice Actor Header */}
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <div className="w-36 sm:w-44 aspect-[2/3] rounded-xl overflow-hidden bg-[#181822] border border-white/10 shrink-0 mx-auto sm:mx-0 shadow-xl">
                  {voiceActor.image ? (
                    <img src={voiceActor.image} alt={voiceActor.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#646478]">
                      <Mic className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {voiceActor.language && (
                        <span className="px-2 py-0.5 rounded bg-[#F01428]/20 text-[#FF6B7B] border border-[#F01428]/30 text-[10px] font-bold uppercase tracking-wider">
                          {voiceActor.language} Voice Actor
                        </span>
                      )}
                      {voiceActor.nativeName && (
                        <span className="text-xs font-semibold text-[#9E9EB2]">{voiceActor.nativeName}</span>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white font-heading">{voiceActor.name}</h2>
                  </div>

                  {voiceActor.alternativeNames.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#9E9EB2] mr-1">Also known as:</span>
                      {voiceActor.alternativeNames.slice(0, 6).map(alt => (
                        <span
                          key={alt}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08] text-[#D4D4E4]"
                        >
                          {alt}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 text-xs">
                    {voiceActor.homeTown && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4] inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#F01428]" /> {voiceActor.homeTown}
                      </span>
                    )}
                    {voiceActor.dateOfBirth && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4] inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#F01428]" /> {voiceActor.dateOfBirth}
                      </span>
                    )}
                    {voiceActor.yearsActive.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-[#D4D4E4]">
                        Active: <strong className="text-white">{voiceActor.yearsActive[0]}–{voiceActor.yearsActive[1] || 'Present'}</strong>
                      </span>
                    )}
                    {typeof voiceActor.favourites === 'number' && voiceActor.favourites > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#16161F] border border-white/[0.06] text-pink-300 inline-flex items-center gap-1">
                        <Heart className="w-3 h-3 fill-pink-400 text-pink-400" /> {voiceActor.favourites.toLocaleString()}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#9E9EB2]">Profile & Bio</span>
                    {renderDescription(voiceActor.description, true)}
                  </div>
                </div>
              </div>

              {/* Characters Voiced in This Anime (Context Highlight) */}
              {voiceActor.rolesInContextAnime.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <h4 className="text-sm font-bold text-white font-heading flex items-center gap-2">
                    <User className="w-4 h-4 text-[#F01428]" />
                    Characters Voiced in This Anime ({voiceActor.rolesInContextAnime.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {voiceActor.rolesInContextAnime.map(r => (
                      <button
                        key={`${r.animeId}-${r.characterId}`}
                        onClick={() =>
                          r.characterId &&
                          pushTarget({
                            type: 'character',
                            id: r.characterId,
                            contextAnimeId: current.contextAnimeId,
                            previewName: r.characterName,
                            previewImage: r.characterImage,
                          })
                        }
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#18151B] hover:bg-[#221A22] border border-[#F01428]/30 text-left transition-all cursor-pointer"
                      >
                        <div className="w-11 h-14 rounded-lg overflow-hidden bg-black/50 shrink-0">
                          {r.characterImage && (
                            <img src={r.characterImage} alt={r.characterName} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{r.characterName}</p>
                          <span className="text-[10px] text-[#FF6B7B] font-semibold uppercase">{r.role} Role</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Other Anime Appearances & Voice Roles */}
              {voiceActor.animeRoles.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <h4 className="text-sm font-bold text-white font-heading flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#F01428]" />
                    Voice Acting Roles & Anime Appearances ({voiceActor.animeRoles.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {voiceActor.animeRoles.map((r, idx) => (
                      <div
                        key={`${r.animeId}-${r.characterId}-${idx}`}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#15151E] border border-white/[0.06] hover:border-white/15 transition-all"
                      >
                        {/* Character Voiced (clickable) */}
                        <button
                          onClick={() =>
                            r.characterId &&
                            pushTarget({
                              type: 'character',
                              id: r.characterId,
                              contextAnimeId: r.animeId,
                              previewName: r.characterName,
                              previewImage: r.characterImage,
                            })
                          }
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group flex-1"
                        >
                          <div className="w-10 h-13 rounded-lg overflow-hidden bg-black/50 shrink-0">
                            {r.characterImage && (
                              <img src={r.characterImage} alt={r.characterName} className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white group-hover:text-[#FF4D61] truncate transition-colors">
                              {r.characterName}
                            </p>
                            <span className="text-[10px] text-[#9E9EB2]">{r.role}</span>
                          </div>
                        </button>

                        {/* Anime Link */}
                        {r.animeId && (
                          <Link
                            to={`/anime/${r.animeId}`}
                            onClick={onClose}
                            className="flex items-center gap-2 text-right min-w-0 max-w-[46%] group"
                            title={r.animeTitle}
                          >
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-[#D4D4E4] group-hover:text-white truncate transition-colors flex items-center justify-end gap-1">
                                <span className="truncate">{r.animeTitle}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 text-[#F01428]" />
                              </p>
                              <span className="text-[10px] text-[#646478]">
                                {r.animeFormat || 'TV'}{r.animeYear ? ` • ${r.animeYear}` : ''}
                              </span>
                            </div>
                            <div className="w-9 h-12 rounded-md overflow-hidden bg-black/50 shrink-0">
                              {r.animeCoverImage && (
                                <img src={r.animeCoverImage} alt={r.animeTitle} className="w-full h-full object-cover" />
                              )}
                            </div>
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
