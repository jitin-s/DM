import React from 'react';
import { ThumbsUp, ThumbsDown } from 'lucide-react';

interface CommentVoteButtonsProps {
  likeCount: number;
  dislikeCount: number;
  userVote: 1 | -1 | 0;
  onVote: (vote: 1 | -1) => void;
}

export const CommentVoteButtons: React.FC<CommentVoteButtonsProps> = ({
  likeCount,
  dislikeCount,
  userVote,
  onVote,
}) => (
  <>
    <button
      type="button"
      onClick={() => onVote(1)}
      aria-label="Like comment"
      className={`h-7 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
        userVote === 1
          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
          : 'bg-[#1B1B26] hover:bg-[#232331] border-white/[0.06] text-[#9E9EB2] hover:text-white'
      }`}
    >
      <ThumbsUp className="w-3.5 h-3.5" />
      <span className="tabular-nums">{likeCount}</span>
    </button>

    <button
      type="button"
      onClick={() => onVote(-1)}
      aria-label="Dislike comment"
      className={`h-7 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
        userVote === -1
          ? 'bg-red-500/20 border-red-500/50 text-red-300'
          : 'bg-[#1B1B26] hover:bg-[#232331] border-white/[0.06] text-[#9E9EB2] hover:text-white'
      }`}
    >
      <ThumbsDown className="w-3.5 h-3.5" />
      <span className="tabular-nums">{dislikeCount}</span>
    </button>
  </>
);
