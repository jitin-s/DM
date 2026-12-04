import React, { useState, useCallback } from 'react';
import {
  Reply,
  Edit3,
  Trash2,
  Flag,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Check,
  X,
  Crown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { CommentVoteButtons } from './CommentVoteButtons';
import { ReplyComposer } from './ReplyComposer';
import { AvatarWithFrame } from '../common/AvatarWithFrame';

export interface CommentAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'user' | 'moderator' | 'admin';
  isPremium?: boolean;
  avatarFrame?: string | null;
}

export interface CommunityComment {
  id: number;
  animeId: string;
  episodeId: string | null;
  userId: string;
  parentId: number | null;
  content: string;
  isEdited: boolean;
  createdAt: string;
  updatedAt?: string;
  author: CommentAuthor;
  likeCount: number;
  dislikeCount: number;
  replyCount: number;
  userVote: 1 | -1 | 0;
  userReported: boolean;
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
  scope: 'anime' | 'episode';
  animeId: string;
  episodeId: string | null;
  isReply?: boolean;
  onVote: (commentId: number, vote: 1 | -1) => Promise<void>;
  onDelete: (commentId: number, parentId: number | null) => Promise<void>;
  onUpdate: (commentId: number, content: string, parentId: number | null) => Promise<boolean>;
  onReplyCreated: (parentId: number) => void;
}

export const CommentCard: React.FC<CommentCardProps> = ({
  comment,
  scope,
  animeId,
  episodeId,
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
  const [showReplies, setShowReplies] = useState(false);
  const [replies, setReplies] = useState<CommunityComment[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);

  const [showReportBox, setShowReportBox] = useState(false);
  const [reportReason, setReportReason] = useState(1);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportedLocal, setReportedLocal] = useState(comment.userReported);
  const [actionError, setActionError] = useState<string | null>(null);

  const baseCommentsEndpoint =
    scope === 'episode' && episodeId
      ? `/api/community/episodes/${encodeURIComponent(episodeId)}/comments`
      : `/api/community/anime/${encodeURIComponent(animeId)}/comments`;

  const loadReplies = useCallback(async () => {
    setLoadingReplies(true);
    try {
      const token = await getAccessToken();
      const query =
        scope === 'episode' && episodeId
          ? `?animeId=${encodeURIComponent(animeId)}&parentId=${comment.id}&limit=30`
          : `?parentId=${comment.id}&limit=30`;
      const res = await fetch(`${baseCommentsEndpoint}${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.comments)) {
        setReplies(data.comments);
      }
    } finally {
      setLoadingReplies(false);
    }
  }, [animeId, baseCommentsEndpoint, comment.id, episodeId, getAccessToken, scope]);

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

  const handleReplySubmit = async (textVal: string): Promise<boolean> => {
    const token = await getAccessToken();
    if (!token) {
      openAuthModal(
        'login',
        {
          type: 'reply',
          animeId,
          episodeId: episodeId || undefined,
          targetId: comment.id,
          createdAt: Date.now(),
        },
        'Sign in to reply to this comment.'
      );
      return false;
    }

    setActionError(null);
    const res = await fetch(baseCommentsEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        animeId,
        content: textVal,
        parentId: comment.id,
      }),
    });

    if (res.status === 401) {
      openAuthModal(
        'login',
        {
          type: 'reply',
          animeId,
          episodeId: episodeId || undefined,
          targetId: comment.id,
          createdAt: Date.now(),
        },
        'Your session expired. Please sign in again.'
      );
      return false;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setActionError(data.error || 'Could not post reply.');
      return false;
    }

    setReplies(prev => [...prev, data.comment]);
    onReplyCreated(comment.id);
    setShowReplyForm(false);
    setShowReplies(true);
    return true;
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
        <AvatarWithFrame
          avatarUrl={comment.author.avatarUrl}
          alt={comment.author.displayName || comment.author.username}
          sizeClass="w-9 h-9 sm:w-10 sm:h-10"
          iconClass="w-4 h-4 text-[#9E9EB2]"
          isPremium={Boolean(comment.author.isPremium)}
          frame={comment.author.avatarFrame || 'royal_gold'}
          showCrown={Boolean(comment.author.isPremium)}
        />

        {/* Body */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm font-bold text-white truncate max-w-[180px]">
              {comment.author.displayName || comment.author.username}
            </span>
            <span className="text-[11px] text-[#7A7A90]">@{comment.author.username}</span>
            {comment.author.isPremium && (
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 inline-flex items-center gap-1">
                <Crown className="w-2.5 h-2.5" />
                VIP
              </span>
            )}
            {comment.author.role !== 'user' && (
              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#F01428]/20 text-[#FF5D6E] border border-[#F01428]/30">
                {comment.author.role}
              </span>
            )}
            <span className="text-[11px] text-[#6E6E82]">•</span>
            <span className="text-[11px] text-[#8E8EA4]">{formatRelativeTime(comment.createdAt)}</span>
            {comment.isEdited && <span className="text-[10px] italic text-[#707085]">(edited)</span>}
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
            <CommentVoteButtons
              likeCount={comment.likeCount}
              dislikeCount={comment.dislikeCount}
              userVote={comment.userVote}
              onVote={vote => onVote(comment.id, vote)}
            />

            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    openAuthModal(
                      'login',
                      {
                        type: 'reply',
                        animeId,
                        episodeId: episodeId || undefined,
                        targetId: comment.id,
                        createdAt: Date.now(),
                      },
                      'Sign in to reply to this comment.'
                    );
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

            {!isOwner &&
              (reportedLocal ? (
                <span className="text-[11px] text-amber-400/90 inline-flex items-center gap-1 px-2 ml-auto">
                  <Check className="w-3 h-3" /> Reported
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      openAuthModal('login', undefined, 'Sign in to report comments.');
                    } else {
                      setShowReportBox(s => !s);
                    }
                  }}
                  className="h-7 px-2 rounded-lg text-xs text-[#8E8EA4] hover:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1 cursor-pointer ml-auto"
                >
                  <Flag className="w-3 h-3" />
                  <span>Report</span>
                </button>
              ))}
          </div>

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

          {showReplyForm && !isReply && (
            <ReplyComposer
              targetAuthor={comment.author.displayName || comment.author.username}
              onSubmit={handleReplySubmit}
              onCancel={() => setShowReplyForm(false)}
            />
          )}

          {!isReply && comment.replyCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleToggleReplies}
                className="text-xs font-bold text-[#F01428] hover:text-[#FF5D6E] inline-flex items-center gap-1 cursor-pointer"
              >
                {showReplies ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>
                  {showReplies
                    ? 'Hide Replies'
                    : `View ${comment.replyCount} ${comment.replyCount === 1 ? 'Reply' : 'Replies'}`}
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
                    scope={scope}
                    animeId={animeId}
                    episodeId={episodeId}
                    isReply
                    onVote={async (rid, vote) => {
                      await onVote(rid, vote);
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
