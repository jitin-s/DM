import React, { useState, useEffect } from 'react';
import { X, Sparkles, ExternalLink, ShieldCheck } from 'lucide-react';
import { ADS_ENABLED, AD_CONFIG, ADSTERRA_SMARTLINK } from '../../../config/adsConfig';
import { useAuth } from '../../../context/AuthContext';

const POPUP_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes cooldown after user cuts/closes popup
const POPUP_STORAGE_KEY = 'dm_sponsored_popup_closed_at';

/**
 * AdsterraPopupModal
 * Responsive on-page popup ad displaying the Adsterra 300x250 Anti-Adblock Banner
 * plus a Smartlink CTA, complete with a prominent Cut (X) close option.
 * Automatically disabled for verified Royal VIP accounts.
 */
export const AdsterraPopupModal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { isPremium } = useAuth();

  useEffect(() => {
    if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || isPremium) {
      setIsOpen(false);
      return;
    }

    try {
      const lastClosed = sessionStorage.getItem(POPUP_STORAGE_KEY);
      if (lastClosed && Date.now() - Number(lastClosed) < POPUP_COOLDOWN_MS) {
        return;
      }
    } catch {
      // Ignore storage access errors in private browsing
    }

    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 2500);

    return () => clearTimeout(timer);
  }, [isPremium]);

  const handleClose = () => {
    setIsOpen(false);
    try {
      sessionStorage.setItem(POPUP_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || isPremium || !isOpen) return null;

  const { key, script, width, height } = AD_CONFIG.adsterra.banner300x250;

  const iframeContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      display: flex;
      justify-content: center;
      align-items: center;
      background: transparent;
    }
  </style>
</head>
<body>
  <script type="text/javascript">
    atOptions = {
      'key' : '${key}',
      'format' : 'iframe',
      'height' : ${height},
      'width' : ${width},
      'params' : {}
    };
  </script>
  <script type="text/javascript" data-cfasync="false" src="${script}"></script>
</body>
</html>`;

  return (
    <div
      className="fixed inset-0 z-[2147483644] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Sponsored Popup Advertisement"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-[360px] rounded-2xl bg-[#12121A] border border-[#F01428]/40 shadow-[0_0_45px_rgba(240,20,40,0.3)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header with Prominent Cut (X) Button */}
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#191924] border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#F01428] animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/90 font-heading">
              Sponsored Spotlight
            </span>
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-[#9E9EB2] font-mono">
              AD
            </span>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Cut / Close popup ad"
            title="Close Ad"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-[#F01428] text-white/90 hover:text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cut</span>
          </button>
        </div>

        {/* Popup Ad Body */}
        <div className="p-3.5 flex flex-col items-center gap-3">
          {/* Adsterra 300x250 Creative */}
          <div className="w-[300px] h-[250px] bg-black/50 rounded-xl overflow-hidden border border-white/10 flex items-center justify-center shrink-0">
            <iframe
              title="DevilMotion Sponsored Popup Banner"
              srcDoc={iframeContent}
              width={width}
              height={height}
              frameBorder="0"
              scrolling="no"
              className="border-0 overflow-hidden w-[300px] h-[250px]"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
            />
          </div>

          {/* Smartlink Featured Action CTA */}
          <a
            href={ADSTERRA_SMARTLINK}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClose}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-[#F01428] to-amber-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#F01428]/25 hover:brightness-110 transition-all active:scale-98"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="truncate">⚡ VIP 4K Ultra Stream Server</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>

          {/* Bottom Cut / Dismiss Option */}
          <div className="w-full flex items-center justify-between text-[11px] text-[#8E8EA8] pt-0.5">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Verified Sponsor
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="text-[#9E9EB2] hover:text-white underline underline-offset-2 cursor-pointer"
            >
              Close &amp; Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdsterraPopupModal;
