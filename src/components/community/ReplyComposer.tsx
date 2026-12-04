import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';

interface ReplyComposerProps {
  targetAuthor: string;
  onSubmit: (content: string) => Promise<boolean>;
  onCancel: () => void;
}

export const ReplyComposer: React.FC<ReplyComposerProps> = ({
  targetAuthor,
  onSubmit,
  onCancel,
}) => {
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || trimmed.length > 1000) return;
    setSubmitting(true);
    try {
      const ok = await onSubmit(trimmed);
      if (ok) {
        setReplyText('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-2.5 space-y-2">
      <textarea
        value={replyText}
        onChange={e => setReplyText(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder={`Reply to ${targetAuthor}...`}
        className="w-full p-2.5 rounded-xl bg-[#0F0F16] border border-white/10 focus:border-[#F01428] text-xs sm:text-sm text-white placeholder-[#646478] focus:outline-none resize-none"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#7A7A90] tabular-nums">{replyText.length} / 1000</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1 rounded-lg bg-white/5 text-xs text-[#9E9EB2] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !replyText.trim()}
            className="px-3 py-1.5 rounded-lg bg-[#F01428] hover:bg-[#D01020] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-3 h-3 animate-spin" />}
            <span>Post Reply</span>
          </button>
        </div>
      </div>
    </form>
  );
};
