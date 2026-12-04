import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MessageSquare, Send, Loader2, User, AlertCircle, Lock, LogIn } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { CommentCard, CommunityComment } from './CommentCard';

interface CommentsSectionProps {
  scope?: 'anime' | 'episode';
  animeId: string;
  episodeId?: string | null;
  episodeNumber?: number;
}

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  scope = 'anime',
  animeId,
  episodeId = null,
  episodeNumber,
}) => {
  const { authState, user, profile, pendingIntent, clearPendingIntent, getAccessToken, openAuthModal } =
    useAuth();
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [sort, setSort] = useState<'newest' | 'most_liked'>('newest');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const [newComment, setNewComment] = useState('');
  const [posting, setPosting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const isEpisodeScope = scope === 'episode' && Boolean(episodeId);
  const sectionDomId = isEpisodeScope ? 'episode-comments' : 'anime-comments';
  const baseCommentsEndpoint = isEpisodeScope
    ? `/api/community/episodes/${encodeURIComponent(String(episodeId))}/comments`
    : `/api/community/anime/${encodeURIComponent(animeId)}/comments`;

  // Clear state cleanly when switching between episodes or anime
  useEffect(() => {
    setComments([]);
    setTotalCount(0);
    setHasMore(false);
    setErrorMsg(null);
  }, [animeId, episodeId, scope]);

  // Restore any pending comment draft cleanly after OAuth / email sign-in without blind auto-posting
  useEffect(() => {
    if (authState !== 'LOGGED_IN' || !user || !pendingIntent) return;
    const matchesTarget = isEpisodeScope
      ? pendingIntent.episodeId === episodeId
      : !pendingIntent.episodeId && pendingIntent.animeId === animeId;

    if (matchesTarget && (pendingIntent.type === 'comment' || pendingIntent.type === 'reply')) {
      if (pendingIntent.type === 'comment' && pendingIntent.draftText) {
        setNewComment(pendingIntent.draftText);
      }
      const el = document.getElementById(sectionDomId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setTimeout(() => composerRef.current?.focus(), 200);
      clearPendingIntent();
    }
  }, [authState, user, pendingIntent, isEpisodeScope, animeId, episodeId, sectionDomId, clearPendingIntent]);

  const loadComments = useCallback(
    async (offsetVal = 0, append = false) => {
      if (!animeId || (scope === 'episode' && !episodeId)) return;
      const seq = ++fetchSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const token = await getAccessToken();
        const extraAnimeParam = isEpisodeScope ? `animeId=${encodeURIComponent(animeId)}&` : '';
        const res = await fetch(
          `${baseCommentsEndpoint}?${extraAnimeParam}sort=${sort}&limit=20&offset=${offsetVal}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' }
        );
        const data = await res.json().catch(() => null);
        if (seq !== fetchSeqRef.current) return;

        if (data?.unavailable) {
          setUnavailable(true);
          return;
        }

        setUnavailable(false);
        const items: CommunityComment[] = Array.isArray(data?.comments) ? data.comments : [];
        if (append) {
          setComments(prev => {
            const seen = new Set(prev.map(c => c.id));
            return [...prev, ...items.filter(i => !seen.has(i.id))];
          });
        } else {
          setComments(items);
        }
        setTotalCount(Number(data?.totalCount ?? items.length));
        setHasMore(Boolean(data?.hasMore));
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [animeId, scope, episodeId, isEpisodeScope, baseCommentsEndpoint, sort, getAccessToken]
  );

  useEffect(() => {
    if (authState === 'INITIALIZING') return;
    loadComments(0, false);
  }, [loadComments, user?.id, authState]);

  const submitTopComment = async (draftContent: string) => {
    const token = await getAccessToken();
    if (!token) {
      openAuthModal(
        'login',
        {
          type: 'comment',
          animeId,
          episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
          draftText: draftContent,
          createdAt: Date.now(),
        },
        'Sign in to post your comment.'
      );
      return;
    }

    setPosting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(baseCommentsEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          animeId,
          content: draftContent,
        }),
      });

      if (res.status === 401) {
        openAuthModal(
          'login',
          {
            type: 'comment',
            animeId,
            episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
            draftText: draftContent,
            createdAt: Date.now(),
          },
          'Your session expired. Sign in again to post.'
        );
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not post comment.');
        return;
      }

      setComments(prev => [data.comment, ...prev]);
      setTotalCount(t => t + 1);
      setNewComment('');
    } finally {
      setPosting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newComment.trim();
    if (!trimmed) {
      setErrorMsg('Please write a comment before posting.');
      return;
    }
    if (!user) {
      openAuthModal(
        'login',
        {
          type: 'comment',
          animeId,
          episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
          draftText: trimmed,
          createdAt: Date.now(),
        },
        'Sign in to post a comment on DevilMotion.'
      );
      return;
    }
    submitTopComment(trimmed);
  };

  const handleVote = useCallback(
    async (commentId: number, vote: 1 | -1) => {
      const token = await getAccessToken();
      if (!token) {
        openAuthModal(
          'login',
          {
            type: 'vote',
            animeId,
            episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
            targetId: commentId,
            createdAt: Date.now(),
          },
          'Sign in to like or dislike comments.'
        );
        return;
      }

      const res = await fetch(`/api/community/comments/${commentId}/vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ vote }),
      });

      if (res.status === 401) {
        openAuthModal(
          'login',
          {
            type: 'vote',
            animeId,
            episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
            targetId: commentId,
            createdAt: Date.now(),
          },
          'Your session expired. Please sign in again.'
        );
        return;
      }

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setComments(prev =>
          prev.map(c =>
            c.id === commentId
              ? {
                  ...c,
                  likeCount: data.likeCount,
                  dislikeCount: data.dislikeCount,
                  userVote: data.userVote,
                }
              : c
          )
        );
      }
    },
    [animeId, episodeId, isEpisodeScope, getAccessToken, openAuthModal]
  );

  const handleDelete = useCallback(
    async (commentId: number, parentId: number | null) => {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(`/api/community/comments/${commentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        if (parentId === null) {
          setComments(prev => prev.filter(c => c.id !== commentId));
          setTotalCount(t => Math.max(0, t - 1));
        } else {
          setComments(prev =>
            prev.map(c =>
              c.id === parentId ? { ...c, replyCount: Math.max(0, c.replyCount - 1) } : c
            )
          );
        }
      }
    },
    [getAccessToken]
  );

  const handleUpdate = useCallback(
    async (commentId: number, content: string, parentId: number | null): Promise<boolean> => {
      const token = await getAccessToken();
      if (!token) return false;
      const res = await fetch(`/api/community/comments/${commentId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content }),
      });
      if (res.ok && parentId === null) {
        setComments(prev =>
          prev.map(c => (c.id === commentId ? { ...c, content, isEdited: true } : c))
        );
      }
      return res.ok;
    },
    [getAccessToken]
  );

  const handleReplyCreated = useCallback((parentId: number) => {
    setComments(prev =>
      prev.map(c => (c.id === parentId ? { ...c, replyCount: c.replyCount + 1 } : c))
    );
  }, []);

  const authorDisplayName =
    profile?.displayName ||
    profile?.username ||
    (user?.user_metadata?.full_name as string) ||
    user?.email?.split('@')[0] ||
    'Member';

  return (
    <section id={sectionDomId} className="space-y-5">
      {/* Section Header & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-1.5 h-6 bg-[#F01428] rounded-full shadow-[0_0_10px_#F01428]" />
          <h2 className="text-xl sm:text-2xl font-black text-white font-heading flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#F01428]" />
            <span>
              {isEpisodeScope ? `Episode ${episodeNumber || ''} Comments` : 'Anime Discussion'}
            </span>
          </h2>
          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[#C4C4D4]">
            {totalCount}
          </span>
        </div>

        <div className="flex p-0.5 rounded-lg bg-[#15151C] border border-white/10 w-fit">
          <button
            type="button"
            onClick={() => setSort('newest')}
            className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              sort === 'newest' ? 'bg-[#F01428] text-white' : 'text-[#9E9EB2] hover:text-white'
            }`}
          >
            Newest
          </button>
          <button
            type="button"
            onClick={() => setSort('most_liked')}
            className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              sort === 'most_liked' ? 'bg-[#F01428] text-white' : 'text-[#9E9EB2] hover:text-white'
            }`}
          >
            Most Liked
          </button>
        </div>
      </div>

      {/* Composer (Authenticated Users) or Sign-In Prompt (Public Visitors) */}
      {authState === 'LOGGED_IN' && user ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 space-y-3 shadow-lg"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-[#1E1E2B] border border-white/10 shrink-0 flex items-center justify-center">
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt={authorDisplayName} className="w-full h-full object-cover" />
              ) : (
                <User className="w-4 h-4 text-[#9E9EB2]" />
              )}
            </div>
            <span className="text-xs font-bold text-white">
              {profile ? `${authorDisplayName} (@${profile.username})` : authorDisplayName}
            </span>
          </div>

          <textarea
            ref={composerRef}
            value={newComment}
            onChange={e => {
              setNewComment(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            maxLength={1000}
            rows={3}
            placeholder={
              isEpisodeScope
                ? `Discuss Episode ${episodeNumber || ''} (mark spoilers carefully)...`
                : 'Share your overall thoughts on this anime (story, animation, characters)...'
            }
            className="w-full p-3 rounded-xl bg-[#171722] border border-white/10 focus:border-[#F01428] text-xs sm:text-sm text-white placeholder-[#646478] focus:outline-none resize-y"
          />

          {errorMsg && (
            <p className="text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] tabular-nums ${
                newComment.length > 900 ? 'text-amber-400 font-bold' : 'text-[#7A7A90]'
              }`}
            >
              {newComment.length} / 1,000 characters
            </span>

            <button
              type="submit"
              disabled={posting}
              className="h-9 px-4 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-[#F01428]/20"
            >
              {posting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{isEpisodeScope ? 'Post Episode Comment' : 'Post Comment'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-lg">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F01428]/15 border border-[#F01428]/30 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-[#F01428]" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-white">
                Sign in to join the conversation
              </p>
              <p className="text-[11px] sm:text-xs text-[#9E9EB2]">
                Comments are visible to everyone, and signed-in members can post comments, replies, and votes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              openAuthModal(
                'login',
                {
                  type: 'comment',
                  animeId,
                  episodeId: isEpisodeScope && episodeId ? episodeId : undefined,
                  createdAt: Date.now(),
                },
                'Sign in with Email, Google, or Discord to comment on DevilMotion.'
              )
            }
            className="h-9 px-4 rounded-xl bg-[#F01428] hover:bg-[#D01020] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-[#F01428]/25 shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In to Comment</span>
          </button>
        </div>
      )}

      {/* Comments Feed */}
      {unavailable ? (
        <div className="p-5 rounded-2xl bg-[#121218] border border-white/[0.06] text-xs text-[#8E8EA4] text-center">
          Comments will appear once the community SQL migration is applied.
        </div>
      ) : loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-[#15151E] border border-white/[0.06]" />
          ))}
        </div>
      ) : comments.length === 0 ? (
        <div className="py-10 px-4 rounded-2xl bg-[#121218] border border-white/[0.06] text-center text-sm text-[#9E9EB2]">
          {isEpisodeScope
            ? `No comments yet for Episode ${episodeNumber || ''}. Be the first to discuss it!`
            : 'No comments yet. Be the first to share your thoughts!'}
        </div>
      ) : (
        <div className="space-y-3">
          {comments.map(c => (
            <CommentCard
              key={c.id}
              comment={c}
              scope={scope}
              animeId={animeId}
              episodeId={isEpisodeScope ? String(episodeId) : null}
              onVote={handleVote}
              onDelete={handleDelete}
              onUpdate={handleUpdate}
              onReplyCreated={handleReplyCreated}
            />
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadComments(comments.length, true)}
                className="px-5 py-2.5 rounded-xl bg-[#181822] hover:bg-[#222230] border border-white/10 hover:border-[#F01428]/40 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F01428]" /> Loading...
                  </>
                ) : (
                  <span>Load More Comments ({totalCount - comments.length} remaining)</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
