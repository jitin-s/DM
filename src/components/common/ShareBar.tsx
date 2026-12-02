import React, { useState } from 'react';
import { Share2, Copy, Check, Send } from 'lucide-react';

interface ShareBarProps {
  title: string;
  description?: string;
  url?: string;
  label?: string;
  className?: string;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const ShareBar: React.FC<ShareBarProps> = ({
  title,
  description,
  url,
  label = 'Share',
  className = '',
}) => {
  const [feedback, setFeedback] = useState<{ key: string; message: string } | null>(null);

  const shareUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
  const shareText = description ? `${title} — ${description}` : title;

  const triggerFeedback = (key: string, message: string) => {
    setFeedback({ key, message });
    setTimeout(() => {
      setFeedback(prev => (prev?.key === key ? null : prev));
    }, 2600);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(shareUrl);
    triggerFeedback('copy', ok ? 'Link copied to clipboard!' : 'Could not copy link');
  };

  const handleDiscordShare = async () => {
    const payload = `**${title}**\n${shareUrl}`;
    const ok = await copyTextSafe(payload);
    triggerFeedback(
      'discord',
      ok ? 'Copied for Discord! Paste in any channel or DM.' : 'Link copied!'
    );
  };

  const handleInstagramShare = async () => {
    const ok = await copyTextSafe(shareUrl);
    triggerFeedback(
      'instagram',
      ok ? 'Link copied! Paste in Instagram Story, Bio, or DM.' : 'Could not copy link'
    );
  };

  const whatsappHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `${shareText}\n${shareUrl}`
  )}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(
    shareUrl
  )}&text=${encodeURIComponent(shareText)}`;

  return (
    <div
      className={`bg-[#121218] border border-white/[0.08] rounded-2xl p-3.5 sm:p-4 shadow-lg space-y-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-[#F01428] shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-white font-heading">{label}</span>
        </div>

        {feedback && (
          <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1 animate-fade-in">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{feedback.message}</span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* WhatsApp */}
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Share on WhatsApp"
          className="h-9 px-3 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#4ADE80] border border-[#25D366]/30 text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95"
        >
          <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.8 14.02c-.24.68-1.41 1.3-1.95 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.37-5.15-4.57-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38.2 0 .41 0 .59.01.19.01.44-.07.69.53.26.62.88 2.15.96 2.31.08.16.13.34.03.54-.1.2-.15.32-.3.5-.15.17-.32.39-.45.52-.15.15-.3.31-.13.61.17.3.76 1.26 1.63 2.04 1.12 1 2.06 1.31 2.36 1.46.3.15.48.13.66-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.7-.17 1.38z" />
          </svg>
          <span>WhatsApp</span>
        </a>

        {/* Telegram */}
        <a
          href={telegramHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Share on Telegram"
          className="h-9 px-3 rounded-xl bg-[#26A5E4]/15 hover:bg-[#26A5E4]/25 text-[#56C2F5] border border-[#26A5E4]/30 text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span>Telegram</span>
        </a>

        {/* Discord */}
        <button
          type="button"
          onClick={handleDiscordShare}
          aria-label="Share on Discord"
          className="h-9 px-3 rounded-xl bg-[#5865F2]/15 hover:bg-[#5865F2]/25 text-[#8E98FF] border border-[#5865F2]/30 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
        >
          <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
          </svg>
          <span>{feedback?.key === 'discord' ? 'Copied!' : 'Discord'}</span>
        </button>

        {/* Instagram */}
        <button
          type="button"
          onClick={handleInstagramShare}
          aria-label="Share on Instagram"
          className="h-9 px-3 rounded-xl bg-gradient-to-r from-pink-500/15 to-purple-500/15 hover:from-pink-500/25 hover:to-purple-500/25 text-pink-300 border border-pink-500/30 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
        >
          <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5zm8.95 1.4a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z" />
          </svg>
          <span>{feedback?.key === 'instagram' ? 'Copied!' : 'Instagram'}</span>
        </button>

        {/* Copy Link */}
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label="Copy link"
          className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-[#F01428] text-white border border-white/10 hover:border-[#F01428] text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
        >
          {feedback?.key === 'copy' ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
