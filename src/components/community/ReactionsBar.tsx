import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const REACTION_TYPES = [
  {
    code: 1,
    emoji: '❤️',
    label: 'Love',
    activeClass: 'bg-rose-500/20 border-rose-500/60 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.25)]',
  },
  {
    code: 2,
    emoji: '🔥',
    label: 'Amazing',
    activeClass: 'bg-amber-500/20 border-amber-500/60 text-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.25)]',
  },
  {
    code: 3,
    emoji: '😂',
    label: 'Funny',
    activeClass: 'bg-yellow-500/20 border-yellow-500/60 text-yellow-300 shadow-[0_0_15px_rgba(234,179,8,0.25)]',
  },
  {
    code: 4,
    emoji: '😢',
    label: 'Sad',
    activeClass: 'bg-sky-500/20 border-sky-500/60 text-sky-300 shadow-[0_0_15px_rgba(14,165,233,0.25)]',
  },
  {
    code: 5,
    emoji: '😡',
    label: 'Angry',
    activeClass: 'bg-red-600/25 border-red-500/60 text-red-300 shadow-[0_0_15px_rgba(220,38,38,0.25)]',
  },
] as const;

interface ReactionsBarProps {
  scope: 'anime' | 'episode';
  targetId: string;
  animeId?: string;
  heading: string;
  subtitlePrompt: string;
}

export const ReactionsBar: React.FC<ReactionsBarProps> = ({
  scope,
  targetId,
  animeId,
  heading,
  subtitlePrompt,
}) => {
  const { authState, user, getAccessToken, openAuthModal } = useAuth();
  const [counts, setCounts] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  const [userReaction, setUserReaction] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submittingCode, setSubmittingCode] = useState<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const reqIdRef = useRef(0);
  const endpoint =
    scope === 'episode'
      ? `/api/community/episodes/${encodeURIComponent(targetId)}/reactions`
      : `/api/community/anime/${encodeURIComponent(targetId)}/reactions`;

  const loadSummary = useCallback(async () => {
    if (!targetId) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setCounts({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    setUserReaction(null);
    setTotal(0);

    try {
      const token = await getAccessToken();
      const res = await fetch(endpoint, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      if (reqId !== reqIdRef.current) return;

      if (data?.unavailable) {
        setUnavailable(true);
      } else {
        setUnavailable(false);
        setCounts(data.counts || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
        setUserReaction(data.userReaction ?? null);
        setTotal(Number(data.total || 0));
      }
    } catch {
      if (reqId === reqIdRef.current) setUnavailable(true);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [endpoint, targetId, getAccessToken]);

  useEffect(() => {
    if (authState === 'INITIALIZING') return;
    loadSummary();
  }, [loadSummary, user?.id, authState]);

  const sendReaction = async (code: number) => {
    const token = await getAccessToken();
    if (!token) {
      openAuthModal(
        'login',
        {
          type: 'react',
          animeId: animeId || (scope === 'anime' ? targetId : undefined),
          episodeId: scope === 'episode' ? targetId : undefined,
          createdAt: Date.now(),
        },
        scope === 'episode'
          ? 'Sign in with your DevilMotion account to react to this episode.'
          : 'Sign in with your DevilMotion account to react to this anime.'
      );
      return;
    }

    setSubmittingCode(code);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reaction: code }),
      });

      if (res.status === 401) {
        openAuthModal(
          'login',
          {
            type: 'react',
            animeId: animeId || (scope === 'anime' ? targetId : undefined),
            episodeId: scope === 'episode' ? targetId : undefined,
            createdAt: Date.now(),
          },
          'Your session expired. Please sign in again to react.'
        );
        return;
      }

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setCounts(data.counts || counts);
        setUserReaction(data.userReaction ?? null);
        setTotal(Number(data.total || 0));
      }
    } finally {
      setSubmittingCode(null);
    }
  };

  return (
    <section
      id={scope === 'episode' ? 'episode-reactions' : 'anime-reactions'}
      className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#F01428]" />
          <h3 className="text-sm sm:text-base font-black text-white font-heading">{heading}</h3>
          {total > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/[0.06] text-[#C4C4D4]">
              {total.toLocaleString()}
            </span>
          )}
        </div>
        <span className="text-[11px] text-[#8E8EA4]">
          {userReaction
            ? 'Your reaction is saved to your account (click again to remove)'
            : subtitlePrompt}
        </span>
      </div>

      {unavailable ? (
        <p className="text-xs text-[#8E8EA4]">
          Reactions will activate once the community SQL migration is applied.
        </p>
      ) : loading ? (
        <div className="flex flex-wrap gap-2.5 animate-pulse">
          {REACTION_TYPES.map(r => (
            <div key={r.code} className="h-10 w-24 rounded-xl bg-[#191924]" />
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 sm:gap-2.5">
          {REACTION_TYPES.map(item => {
            const isSelected = userReaction === item.code;
            const count = counts[item.code] || 0;
            const busy = submittingCode === item.code;

            return (
              <button
                key={item.code}
                type="button"
                disabled={submittingCode !== null}
                onClick={() => sendReaction(item.code)}
                className={`h-10 px-3 sm:px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all duration-150 cursor-pointer active:scale-95 disabled:opacity-60 ${
                  isSelected
                    ? item.activeClass
                    : 'bg-[#181822] hover:bg-[#20202D] border-white/10 hover:border-white/25 text-[#D4D4E4] hover:text-white'
                }`}
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <span className="text-base leading-none">{item.emoji}</span>
                )}
                <span>{item.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold tabular-nums ${
                    isSelected ? 'bg-black/30 text-white' : 'bg-white/[0.06] text-[#9E9EB2]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
