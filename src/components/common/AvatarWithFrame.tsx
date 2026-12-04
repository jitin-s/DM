import React from 'react';
import { Crown, User } from 'lucide-react';
import { AvatarFrameId } from '../../context/PreferencesContext';

export interface AvatarFrameOption {
  id: AvatarFrameId;
  label: string;
  description: string;
  ringClass: string;
  glowClass: string;
}

export const AVATAR_FRAME_OPTIONS: AvatarFrameOption[] = [
  {
    id: 'royal_gold',
    label: 'Royal Gold Crown',
    description: 'Imperial gold crest reserved for verified VIP Admins',
    ringClass: 'ring-2 ring-amber-400 border-amber-300',
    glowClass: 'shadow-[0_0_14px_rgba(251,191,36,0.55)]',
  },
  {
    id: 'crimson_oni',
    label: 'Crimson Oni Flame',
    description: 'Blazing DevilMotion crimson aura',
    ringClass: 'ring-2 ring-[#F01428] border-[#FF5D6E]',
    glowClass: 'shadow-[0_0_14px_rgba(240,20,40,0.6)]',
  },
  {
    id: 'celestial_aura',
    label: 'Celestial Violet',
    description: 'Astral diamond violet shimmer',
    ringClass: 'ring-2 ring-violet-400 border-fuchsia-300',
    glowClass: 'shadow-[0_0_14px_rgba(167,139,250,0.55)]',
  },
  {
    id: 'obsidian_crown',
    label: 'Obsidian Emerald',
    description: 'Dark slate frame with emerald core glow',
    ringClass: 'ring-2 ring-emerald-400 border-emerald-200',
    glowClass: 'shadow-[0_0_14px_rgba(52,211,153,0.5)]',
  },
  {
    id: 'none',
    label: 'Minimal Clean',
    description: 'Subtle clean border without outer aura',
    ringClass: 'border border-white/15',
    glowClass: '',
  },
];

interface AvatarWithFrameProps {
  avatarUrl?: string | null;
  alt: string;
  sizeClass?: string;
  iconClass?: string;
  isPremium?: boolean;
  frame?: AvatarFrameId | string | null;
  showCrown?: boolean;
}

export const AvatarWithFrame: React.FC<AvatarWithFrameProps> = ({
  avatarUrl,
  alt,
  sizeClass = 'w-9 h-9',
  iconClass = 'w-4 h-4 text-[#9E9EB2]',
  isPremium = false,
  frame = 'none',
  showCrown = false,
}) => {
  const effectiveFrame = isPremium
    ? AVATAR_FRAME_OPTIONS.find(f => f.id === frame) || AVATAR_FRAME_OPTIONS[0]
    : AVATAR_FRAME_OPTIONS[AVATAR_FRAME_OPTIONS.length - 1];

  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      <div
        className={`w-full h-full rounded-full overflow-hidden bg-[#20202C] flex items-center justify-center transition-all ${effectiveFrame.ringClass} ${effectiveFrame.glowClass}`}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={alt}
            loading="lazy"
            className="w-full h-full object-cover"
          />
        ) : (
          <User className={iconClass} />
        )}
      </div>
      {isPremium && showCrown && (
        <span
          title="DevilMotion Royal VIP"
          className="absolute -top-1.5 -right-1 w-4 h-4 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-black flex items-center justify-center shadow-md border border-black/40"
        >
          <Crown className="w-2.5 h-2.5 fill-current" />
        </span>
      )}
    </div>
  );
};
