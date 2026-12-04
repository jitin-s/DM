import React, { useState, useEffect } from 'react';
import { X, Crown, ExternalLink, Sparkles } from 'lucide-react';
import { ADS_ENABLED, AD_CONFIG, ADSTERRA_SMARTLINK } from '../../../config/adsConfig';
import { useAuth } from '../../../context/AuthContext';

const FLOATING_DISMISSED_KEY = 'dm_sponsored_floating_dismissed';

/**
 * AdsterraFloatingPopup
 * Responsive floating bottom-corner popup card promoting VIP 4K streaming
 * with an always-accessible Cut (X) dismiss button.
 * Automatically disabled for verified Royal VIP accounts.
 */
export const AdsterraFloatingPopup: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const { isPremium } = useAuth();

  useEffect(() => {
    if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || isPremium) {
      setVisible(false);
      return;
    }

    try {
      if (sessionStorage.getItem(FLOATING_DISMISSED_KEY) === '1') {
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const timer = setTimeout(() => {
      setVisible(true);
    }, 5500);

    return () => clearTimeout(timer);
  }, [isPremium]);

  const handleCut = () => {
    setVisible(false);
    try {
      sessionStorage.setItem(FLOATING_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || isPremium || !visible) return null;

  return (
    <div
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[340px] z-40 rounded-2xl bg-[#14141F]/95 backdrop-blur-md border border-amber-500/40 shadow-[0_10px_35px_rgba(0,0,0,0.75)] p-3 animate-fade-in"
      role="complementary"
      aria-label="Sponsored Floating Offer"
    >
      {/* Prominent Cut (X) Button */}
      <button
        type="button"
        onClick={handleCut}
        aria-label="Cut floating ad"
        title="Cut / Close Ad"
        className="absolute -top-2.5 -right-2 w-7 h-7 rounded-full bg-[#1C1C28] hover:bg-[#F01428] text-white border border-white/20 shadow-lg flex items-center justify-center transition-colors cursor-pointer z-10"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-[#F01428] flex items-center justify-center shrink-0 shadow-md shadow-[#F01428]/30">
          <Crown className="w-5 h-5 text-white" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Sponsored
            </span>
            <span className="text-[10px] text-[#9E9EB2] truncate">VIP 4K Mirror Ready</span>
          </div>
          <p className="text-xs font-bold text-white truncate mt-0.5">
            Watch Anime in 4K Ultra HD
          </p>
        </div>

        <a
          href={ADSTERRA_SMARTLINK}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#F01428] to-amber-500 hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 shadow-md transition-all active:scale-95"
        >
          <Sparkles className="w-3 h-3" />
          <span>Open</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
};

export default AdsterraFloatingPopup;
