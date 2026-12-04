import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  Reply,
  Edit3,
  Trash2,
  Flag,
  Send,
  Loader2,
  User,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Check,
  X,
  Lock,
  LogIn,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export interface CommentAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'user' | 'moderator' | 'admin';
}

export interface CommunityComment {
  id: number;
  animeId: string;
  userId: string;
  parentId: number | null;
  content: string;
  isEdited: boolean;
  createdAt: string;
  author: CommentAuthor;
  likeCount: number;
  dislikeCount: number;
  replyCount: number;
  userVote: 1 | -1 | 0;
  userReported: boolean;
}

interface CommentsSectionProps {
  animeId: string;
}

const REPORT_REASONS = [
  { value: 1, label: 'Spam or self-promotion' },
  { value: 2, label: 'Harassment or hate speech' },
  { value: 3, label: 'Unmarked major spoilers' },
  { value: 4, label: 'Inappropriate or offensive content' },
  { value: 5, label: 'Other rule violation' },
];

function formatRelativeTime(isoDate: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

interface CommentCardProps {
  comment: CommunityComment;
  animeId: string;
  isReply?: boolean;
  onVote: (commentId: number, vote: 1 | -1) => Promise<void>;
  onDelete: (commentId: number, parentId: number | null) => Promise<void>;
  onUpdate: (commentId: number, content: string, parentId: number | null) => Promise<boolean>;
  onReplyCreated: (parentId: number, reply: CommunityComment) => void;
}

const CommentCard: React.FC<CommentCardProps> = ({
  comment,
  animeId,
  isReply = false,
  onVote,
  onDelete,
  onUpdate,
  onReplyCreated,
}) => {
  const { user, profile, getAccessToken, openAuthModal } = useAuth();
  const isOwner = Boolean(user?.id && user.id === comment.userId);
  const isMod = Boolean(profile && (profile.role === 'admin' || profile.role === 'moderator'));

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);
  const [savingEdit, setSavingEdit] = useState(false);

  const [showReplyForm, setShowReplyForm] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  const [showReplies, setShowReplies] = useState(false);
  const [replies, setReplies] = useState<CommunityComment[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);

  const [showReportBox, setShowReportBox] = useState(false);
  const [reportReason, setReportReason] = useState(1);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportedLocal, setReportedLocal] = useState(comment.userReported);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadReplies = useCallback(async () => {
    setLoadingReplies(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        `/api/community/anime/${encodeURIComponent(animeId)}/comments?parentId=${comment.id}&limit=30`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' }
      );
      const data = await res.json().catch(() => null);
      if (data?.comments) {
        setReplies(data.comments);
      }
    } finally {
      setLoadingReplies(false);
    }
  }, [animeId, comment.id, getAccessToken]);

  const handleToggleReplies = () => {
    const next = !showReplies;
    setShowReplies(next);
    if (next && replies.length === 0 && comment.replyCount > 0) {
      loadReplies();
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editText.trim();
    if (!trimmed || trimmed.length > 1000) return;
    setSavingEdit(true);
    const ok = await onUpdate(comment.id, trimmed, comment.parentId);
    setSavingEdit(false);
    if (ok) setIsEditing(false);
  };

  const submitReply = async (textVal: string) => {
    const token = await getAccessToken();
    if (!token) {
      openAuthModal('login', () => submitReply(textVal), 'Sign in to post a reply.');
      return;
    }

    setPostingReply(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/community/anime/${encodeURIComponent(animeId)}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content: textVal, parentId: comment.id }),
      });

      if (res.status === 401) {
        openAuthModal('login', () => submitReply(textVal), 'Session expired. Please sign in again.');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setActionError(data.error || 'Could not post reply.');
        return;
      }

      setReplies(prev => [...prev, data.comment]);
      onReplyCreated(comment.id, data.comment);
      setReplyText('');
      setShowReplyForm(false);
      setShowReplies(true);
    } finally {
      setPostingReply(false);
    }
  };

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || trimmed.length > 1000) return;
    if (!user) {
      openAuthModal('login', () => submitReply(trimmed), 'Sign in to reply to this comment.');
      return;
    }
    submitReply(trimmed);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getAccessToken();
    if (!token) {
      openAuthModal('login', undefined, 'Sign in to report inappropriate comments.');
      return;
    }
    setReporting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/community/comments/${comment.id}/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: reportReason, details: reportDetails.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok || data.code === 'ALREADY_REPORTED') {
        setReportedLocal(true);
        setShowReportBox(false);
      } else {
        setActionError(data.error || 'Could not submit report.');
      }
    } finally {
      setReporting(false);
    }
  };

  return (
    <div
      className={`rounded-xl border transition-colors ${
        isReply
          ? 'bg-[#14141C] border-white/[0.05] p-3'
          : 'bg-[#15151E] border-white/[0.07] p-3.5 sm:p-4'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Avatar */}
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden bg-[#20202C] border border-white/10 shrink-0 flex items-center justify-center">
          {comment.author.avatarUrl ? (
            <img
              src={comment.author.avatarUrl}
              alt={comment.author.displayName}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-4 h-4 text-[#9E9EB2]" />
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm font-bold text-white truncate max-w-[180px]">
              {comment.author.displayName}
            </span>
            <span className="text-[11px] text-[#7A7A90]">@{comment.author.username}</span>
            {comment.author.role !== 'user' && (
              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#F01428]/20 text-[#FF5D6E] border border-[#F01428]/30">
                {comment.author.role}
              </span>
            )}
            <span className="text-[11px] text-[#6E6E82]">•</span>
            <span className="text-[11px] text-[#8E8EA4]">{formatRelativeTime(comment.createdAt)}</span>
            {comment.isEdited && (
              <span className="text-[10px] italic text-[#707085]">(edited)</span>
            )}
          </div>

          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2 pt-1">
              <textarea
                value={editText}
                onChange={e => setEditText(e.target.value)}
                maxLength={1000}
                rows={3}
                className="w-full p-2.5 rounded-xl bg-[#0F0F16] border border-white/15 focus:border-[#F01428] text-xs sm:text-sm text-white focus:outline-none resize-y"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#7A7A90]">{editText.length} / 1000</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setEditText(comment.content);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#C4C4D4] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit || !editText.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#F01428] hover:bg-[#D01020] text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <p className="text-xs sm:text-sm text-[#D8D8E6] leading-relaxed whitespace-pre-wrap break-words">
              {comment.content}
            </p>
          )}

          {actionError && (
            <p className="text-[11px] text-red-400 flex items-center gap-1 pt-0.5">
              <AlertCircle className="w-3 h-3 shrink-0" /> {actionError}
            </p>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-1.5">
            {/* Account-based Like */}
            <button
              type="button"
              onClick={() => onVote(comment.id, 1)}
              className={`h-7 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                comment.userVote === 1
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                  : 'bg-[#1B1B26] hover:bg-[#232331] border-white/[0.06] text-[#9E9EB2] hover:text-white'
              }`}
              aria-label="Like comment"
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              <span className="tabular-nums">{comment.likeCount}</span>
            </button>

            {/* Account-based Dislike */}
            <button
              type="button"
              onClick={() => onVote(comment.id, -1)}
              className={`h-7 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                comment.userVote === -1
                  ? 'bg-red-500/20 border-red-500/50 text-red-300'
                  : 'bg-[#1B1B26] hover:bg-[#232331] border-white/[0.06] text-[#9E9EB2] hover:text-white'
              }`}
              aria-label="Dislike comment"
            >
              <ThumbsDown className="w-3.5 h-3.5" />
              <span className="tabular-nums">{comment.dislikeCount}</span>
            </button>

            {/* Reply trigger (on top-level comments) */}
            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    openAuthModal('login', () => setShowReplyForm(true), 'Sign in to reply.');
                  } else {
                    setShowReplyForm(s => !s);
                  }
                }}
                className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-[#B8B8CC] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <Reply className="w-3.5 h-3.5" />
                <span>Reply</span>
              </button>
            )}

            {/* Edit / Delete (owner or verified moderator) */}
            {isOwner && !isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="h-7 px-2 rounded-lg text-xs text-[#9E9EB2] hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}
            {(isOwner || isMod) && (
              <button
                type="button"
                onClick={() => onDelete(comment.id, comment.parentId)}
                className="h-7 px-2 rounded-lg text-xs text-[#9E9EB2] hover:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            )}

            {/* Report (other users' comments) */}
            {!isOwner && (
              reportedLocal ? (
                <span className="text-[11px] text-amber-400/90 inline-flex items-center gap-1 px-2">
                  <Check className="w-3 h-3" /> Reported
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      openAuthModal('login', () => setShowReportBox(true), 'Sign in to report comments.');
                    } else {
                      setShowReportBox(s => !s);
                    }
                  }}
                  className="h-7 px-2 rounded-lg text-xs text-[#8E8EA4] hover:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1 cursor-pointer ml-auto"
                >
                  <Flag className="w-3 h-3" />
                  <span>Report</span>
                </button>
              )
            )}
          </div>

          {/* Inline Report Box */}
          {showReportBox && (
            <form
              onSubmit={handleReportSubmit}
              className="mt-2 p-3 rounded-xl bg-[#0F0F16] border border-amber-500/30 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-300">Report Comment</span>
                <button
                  type="button"
                  onClick={() => setShowReportBox(false)}
                  className="text-[#9E9EB2] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <select
                value={reportReason}
                onChange={e => setReportReason(Number(e.target.value))}
                className="w-full h-9 px-2.5 rounded-lg bg-[#181823] border border-white/10 text-xs text-white focus:outline-none"
              >
                {REPORT_REASONS.map(r => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                maxLength={300}
                value={reportDetails}
                onChange={e => setReportDetails(e.target.value)}
                placeholder="Optional note for moderators..."
                className="w-full h-8 px-2.5 rounded-lg bg-[#181823] border border-white/10 text-xs text-white placeholder-[#646478] focus:outline-none"
              />
              <button
                type="submit"
                disabled={reporting}
                className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {reporting ? 'Sending...' : 'Submit Report'}
              </button>
            </form>
          )}

          {/* Inline Reply Form */}
          {showReplyForm && !isReply && (
            <form onSubmit={handleReplySubmit} className="mt-2.5 space-y-2">
              <textarea
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder={`Reply to ${comment.author.displayName}...`}
                className="w-full p-2.5 rounded-xl bg-[#0F0F16] border border-white/10 focus:border-[#F01428] text-xs sm:text-sm text-white placeholder-[#646478] focus:outline-none resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#7A7A90]">{replyText.length} / 1000</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReplyForm(false)}
                    className="px-3 py-1 rounded-lg bg-white/5 text-xs text-[#9E9EB2] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={postingReply || !replyText.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#F01428] hover:bg-[#D01020] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {postingReply && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Post Reply</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* View Replies Toggle & Nested List */}
          {!isReply && comment.replyCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleToggleReplies}
                className="text-xs font-bold text-[#F01428] hover:text-[#FF5D6E] inline-flex items-center gap-1 cursor-pointer"
              >
                {showReplies ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>
                  {showReplies ? 'Hide Replies' : `View ${comment.replyCount} ${comment.replyCount === 1 ? 'Reply' : 'Replies'}`}
                </span>
              </button>
            </div>
          )}

          {showReplies && (
            <div className="pt-2 space-y-2.5 pl-2 sm:pl-4 border-l-2 border-white/[0.08]">
              {loadingReplies ? (
                <div className="text-xs text-[#9E9EB2] flex items-center gap-2 py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F01428]" /> Loading replies...
                </div>
              ) : (
                replies.map(r => (
                  <CommentCard
                    key={r.id}
                    comment={r}
                    animeId={animeId}
                    isReply
                    onVote={async (rid, vote) => {
                      await onVote(rid, vote);
                      // Sync local reply count optimistically via reload or parent handler
                      loadReplies();
                    }}
                    onDelete={async (rid, pid) => {
                      await onDelete(rid, pid);
                      setReplies(prev => prev.filter(x => x.id !== rid));
                    }}
                    onUpdate={async (rid, text, pid) => {
                      const ok = await onUpdate(rid, text, pid);
                      if (ok) {
                        setReplies(prev =>
                          prev.map(x => (x.id === rid ? { ...x, content: text, isEdited: true } : x))
                        );
                      }
                      return ok;
                    }}
                    onReplyCreated={onReplyCreated}
                  />
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const CommentsSection: React.FC<CommentsSectionProps> = ({ animeId }) => {
  const { user, profile, getAccessToken, openAuthModal } = useAuth();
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

  const loadComments = useCallback(
    async (offsetVal = 0, append = false) => {
      if (!animeId) return;
      const seq = ++fetchSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const token = await getAccessToken();
        const res = await fetch(
          `/api/community/anime/${encodeURIComponent(animeId)}/comments?sort=${sort}&limit=20&offset=${offsetVal}`,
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
        setTotalCount(Number(data?.totalCount || items.length));
        setHasMore(Boolean(data?.hasMore));
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [animeId, sort, getAccessToken]
  );

  useEffect(() => {
    loadComments(0, false);
  }, [loadComments, user?.id]);

  const submitTopComment = useCallback(
    async (draftContent: string) => {
      const token = await getAccessToken();
      if (!token) {
        openAuthModal('login', () => submitTopComment(draftContent), 'Sign in to post your comment.');
        return;
      }

      setPosting(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/community/anime/${encodeURIComponent(animeId)}/comments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content: draftContent }),
        });

        if (res.status === 401) {
          openAuthModal('login', () => submitTopComment(draftContent), 'Session expired. Sign in again.');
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
    },
    [animeId, getAccessToken, openAuthModal]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newComment.trim();
    if (!trimmed) {
      setErrorMsg('Please write a comment before posting.');
      return;
    }
    if (!user) {
      openAuthModal('login', () => submitTopComment(trimmed), 'Sign in to post a comment on DevilMotion.');
      return;
    }
    submitTopComment(trimmed);
  };

  const handleVote = useCallback(
    async (commentId: number, vote: 1 | -1) => {
      const token = await getAccessToken();
      if (!token) {
        openAuthModal('login', () => handleVote(commentId, vote), 'Sign in to like or dislike comments.');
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
        openAuthModal('login', () => handleVote(commentId, vote), 'Session expired. Sign in again.');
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
    [getAccessToken, openAuthModal]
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

  return (
    <section id="anime-comments" className="space-y-5">
      {/* Section Header & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-1.5 h-6 bg-[#F01428] rounded-full shadow-[0_0_10px_#F01428]" />
          <h2 className="text-xl sm:text-2xl font-black text-white font-heading flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#F01428]" />
            <span>Comments</span>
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

      {/* Comment Composer (Authenticated Users Only — Public Read-Only Banner for Guests) */}
      {user ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#121218] border border-white/[0.08] p-4 space-y-3 shadow-lg"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-[#1E1E2B] border border-white/10 shrink-0 flex items-center justify-center">
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
              ) : (
                <User className="w-4 h-4 text-[#9E9EB2]" />
              )}
            </div>
            <span className="text-xs font-bold text-white">
              {profile ? `${profile.displayName} (@${profile.username})` : user.email || 'Signed-in Member'}
            </span>
          </div>

          <textarea
            value={newComment}
            onChange={e => {
              setNewComment(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            maxLength={1000}
            rows={3}
            placeholder="Share your thoughts about this anime (no spoilers without warning)..."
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
              <span>Post Comment</span>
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
            onClick={() => openAuthModal('login', undefined, 'Sign in to post a comment on DevilMotion.')}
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
          No comments yet. Be the first to share your thoughts!
        </div>
      ) : (
        <div className="space-y-3">
          {comments.map(c => (
            <CommentCard
              key={c.id}
              comment={c}
              animeId={animeId}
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
