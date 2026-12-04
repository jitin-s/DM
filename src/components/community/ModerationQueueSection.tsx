import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, Trash2, Check, Loader2, ExternalLink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const REASON_LABELS: Record<number, string> = {
  1: 'Spam / Self-Promotion',
  2: 'Harassment / Hate Speech',
  3: 'Unmarked Spoilers',
  4: 'Inappropriate Content',
  5: 'Other Violation',
};

export const ModerationQueueSection: React.FC = () => {
  const { profile, getAccessToken, openAuthModal } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);

  const isAuthorized = Boolean(profile && (profile.role === 'admin' || profile.role === 'moderator'));

  const loadReports = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch('/api/community/moderation/reports?status=0', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Access denied.');
        return;
      }
      setReports(Array.isArray(data.reports) ? data.reports : []);
    } finally {
      setLoading(false);
    }
  }, [getAccessToken, isAuthorized]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleResolve = async (reportId: number, action: 'remove_comment' | 'dismiss') => {
    const token = await getAccessToken();
    if (!token) return;
    setActingId(reportId);
    try {
      const res = await fetch(`/api/community/moderation/reports/${reportId}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        setReports(prev => prev.filter(r => r.id !== reportId));
      }
    } finally {
      setActingId(null);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="bg-[#121218] border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-white font-heading">Community Moderation Queue</h3>
            <p className="text-xs text-[#9E9EB2]">
              Sign in with an administrator or moderator account to review flagged comments.
            </p>
          </div>
        </div>
        {!profile && (
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="px-4 py-2 rounded-xl bg-[#F01428] hover:bg-[#D01020] text-xs font-bold text-white cursor-pointer shrink-0"
          >
            Moderator Sign In
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#121218] border border-white/[0.08] rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-[#F01428]" />
          <h3 className="text-base font-bold text-white font-heading">
            Flagged Comments Queue ({reports.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={loadReports}
          className="text-xs font-semibold text-[#9E9EB2] hover:text-white cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[#9E9EB2] py-4">
          <Loader2 className="w-4 h-4 animate-spin text-[#F01428]" /> Loading pending reports...
        </div>
      ) : reports.length === 0 ? (
        <p className="text-xs text-[#9E9EB2] py-4">No pending comment reports right now.</p>
      ) : (
        <div className="space-y-3">
          {reports.map(r => (
            <div
              key={r.id}
              className="p-3.5 rounded-xl bg-[#181822] border border-white/[0.06] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold text-[10px]">
                    {REASON_LABELS[r.reason] || 'Flagged'}
                  </span>
                  <span className="text-[#9E9EB2]">
                    Reported by <strong className="text-white">@{r.reporter?.username || 'user'}</strong>
                  </span>
                </div>
                {r.comment?.anime_id && (
                  <Link
                    to={
                      r.comment?.episode_id && r.comment.episode_id.includes(':ep:')
                        ? `/watch/${r.comment.anime_id}?ep=${r.comment.episode_id.split(':ep:')[1]}`
                        : `/anime/${r.comment.anime_id}`
                    }
                    className="text-[11px] text-[#F01428] hover:underline inline-flex items-center gap-1 font-semibold"
                  >
                    {r.comment?.episode_id ? `Episode (${r.comment.episode_id})` : `Anime #${r.comment.anime_id}`}{' '}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>

              <div className="p-2.5 rounded-lg bg-[#101016] border border-white/5 text-xs text-[#D4D4E4]">
                <p className="text-[11px] text-[#8E8EA4] mb-1">
                  Author: @{r.comment?.author?.username || 'unknown'}
                </p>
                <p className="whitespace-pre-wrap break-words">{r.comment?.content || '[Comment removed]'}</p>
              </div>

              {r.details && (
                <p className="text-[11px] text-[#9E9EB2] italic">Reporter note: {r.details}</p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={actingId === r.id}
                  onClick={() => handleResolve(r.id, 'remove_comment')}
                  className="h-8 px-3 rounded-lg bg-[#F01428] hover:bg-[#D01020] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Comment
                </button>
                <button
                  type="button"
                  disabled={actingId === r.id}
                  onClick={() => handleResolve(r.id, 'dismiss')}
                  className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#D4D4E4] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Dismiss Report
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
