import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Flame, Sparkles, Download, Zap, Crown, X, ShieldCheck } from 'lucide-react';
import { ADS_ENABLED, ADSTERRA_SMARTLINK } from '../../../config/adsConfig';
import { useAuth } from '../../../context/AuthContext';

interface AdsterraSmartlinkButtonProps {
  variant?: 'server' | 'download' | 'nav' | 'details' | 'banner';
  className?: string;
  label?: string;
  dismissible?: boolean;
}

export const AdsterraSmartlinkButton: React.FC<AdsterraSmartlinkButtonProps> = ({
  variant = 'server',
  className = '',
  label,
  dismissible = true,
}) => {
  const [dismissed, setDismissed] = useState(false);
  const { isPremium, isAdmin, isAdFree, openProfileModal } = useAuth();

  if (isAdFree) {
    if ((isPremium || isAdmin) && variant === 'nav') {
      const badgeClass = `h-9 items-center justify-center gap-1.5 px-3 text-xs font-extrabold leading-none whitespace-nowrap rounded-lg border border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-[#F01428]/20 to-amber-500/20 text-amber-200 hover:text-white hover:border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.28)] transition-all duration-150 shrink-0 ${
        className.includes('flex') || className.includes('hidden') ? className : `inline-flex ${className}`
      }`;

      if (isAdmin) {
        return (
          <Link
            to="/admin"
            className={badgeClass}
            title="Royal VIP Ad-Free Active • Open Admin Operations Console"
          >
            <Crown className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
            <span className="leading-none">VIP ADMIN</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          </Link>
        );
      }

      return (
        <button
          type="button"
          onClick={openProfileModal}
          className={`${badgeClass} cursor-pointer`}
          title="DevilMotion Royal VIP — 100% Ad-Free Active"
        >
          <Crown className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
          <span className="leading-none">ROYAL VIP</span>
        </button>
      );
    }

    // Completely Ad-Free on banners, details, downloads, and server selectors
    return null;
  }

  if (!ADS_ENABLED || (variant === 'banner' && dismissed)) return null;

  if (variant === 'nav') {
    return (
      <a
        href={ADSTERRA_SMARTLINK}
        target="_blank"
        rel="noopener noreferrer"
        className={`h-9 items-center justify-center gap-1.5 px-3 text-xs font-bold leading-none whitespace-nowrap rounded-lg border border-amber-500/40 bg-gradient-to-r from-amber-500/20 via-[#F01428]/25 to-amber-500/20 text-amber-300 hover:text-white hover:border-amber-400 hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] transition-all duration-150 active:scale-95 shrink-0 group ${
          className.includes('flex') || className.includes('hidden') ? className : `inline-flex ${className}`
        }`}
        title="Access DevilMotion VIP Ultra Stream (Sponsored)"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#f59e0b] shrink-0" />
        <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0 transition-transform duration-150 group-hover:scale-110" />
        <span className="leading-none">{label || 'VIP 4K'}</span>
        <ExternalLink className="w-3 h-3 text-amber-400/80 shrink-0" />
      </a>
    );
  }

  if (variant === 'download') {
    return (
      <a
        href={ADSTERRA_SMARTLINK}
        target="_blank"
        rel="noopener noreferrer"
        className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-emerald-300 bg-gradient-to-r from-emerald-600/20 via-emerald-500/25 to-teal-500/20 hover:from-emerald-600/35 hover:to-teal-500/35 border border-emerald-500/40 hover:border-emerald-400 shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/25 transition-all duration-300 active:scale-95 group cursor-pointer ${className}`}
        title="Download in Ultra HD 1080p / 4K (High Speed)"
      >
        <Download className="w-4 h-4 text-emerald-400 group-hover:-translate-y-0.5 transition-transform" />
        <span>{label || '⚡ Download Episode (1080p / 4K)'}</span>
        <ExternalLink className="w-3.5 h-3.5 text-emerald-400/80 ml-auto sm:ml-0" />
      </a>
    );
  }

  if (variant === 'details') {
    return (
      <a
        href={ADSTERRA_SMARTLINK}
        target="_blank"
        rel="noopener noreferrer"
        className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-amber-300 bg-gradient-to-r from-amber-500/20 via-[#F01428]/30 to-amber-500/20 hover:from-amber-500/30 hover:to-[#F01428]/45 border border-amber-500/40 hover:border-amber-400 transition-all duration-300 flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/15 hover:shadow-[0_0_20px_rgba(245,158,11,0.35)] cursor-pointer active:scale-98 group ${className}`}
        title="Stream in Ultra HD 4K without buffer"
      >
        <Zap className="w-4 h-4 text-amber-400 fill-amber-400 group-hover:scale-110 transition-transform" />
        <span>{label || '⚡ Watch in 4K HDR Ultra (VIP Node)'}</span>
        <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
      </a>
    );
  }

  if (variant === 'banner') {
    return (
      <div
        className={`relative w-full p-4 rounded-2xl bg-gradient-to-r from-[#1E1114] via-[#16121D] to-[#1E1114] border border-[#F01428]/30 hover:border-[#F01428]/60 shadow-xl shadow-black/60 flex flex-col sm:flex-row items-center justify-between gap-3 group transition-all duration-300 hover:shadow-[0_0_25px_rgba(240,20,40,0.25)] ${className}`}
      >
        {dismissible && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Cut / Close sponsored banner"
            title="Close Ad"
            className="absolute top-2 right-2 w-6 h-6 rounded-lg bg-white/10 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white flex items-center justify-center transition-colors cursor-pointer z-10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <a
          href={ADSTERRA_SMARTLINK}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full pr-6 sm:pr-7"
        >
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F01428] to-amber-500 flex items-center justify-center shrink-0 shadow-md shadow-[#F01428]/30 group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5 text-white animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded bg-[#F01428] text-white">
                  VIP NODE
                </span>
                <span className="text-xs text-[#9E9EB2]">Zero Buffering • 4K 60FPS</span>
              </div>
              <h4 className="text-sm sm:text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                {label || 'Unlock Ultra HD 4K Cinema Streaming & Fast Mirrors'}
              </h4>
            </div>
          </div>

          <div className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-[#F01428] text-white text-xs font-bold shrink-0 shadow-md group-hover:brightness-110 transition-all">
            <span>Access VIP Stream</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </div>
        </a>
      </div>
    );
  }

  // Default: server variant
  return (
    <a
      href={ADSTERRA_SMARTLINK}
      target="_blank"
      rel="noopener noreferrer"
      className={`text-xs px-3 py-1.5 rounded-lg border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-[#F01428]/25 to-amber-500/15 hover:from-amber-500/25 hover:to-[#F01428]/35 text-amber-300 font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 shadow-sm shadow-amber-500/10 active:scale-95 group ${className}`}
      title="Direct VIP 4K Ultra Server (Sponsored)"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
      <Flame className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform" />
      <span>{label || '⚡ VIP 4K Server'}</span>
      <ExternalLink className="w-3 h-3 text-amber-400" />
    </a>
  );
};

export default AdsterraSmartlinkButton;
