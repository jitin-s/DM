import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ADS_ENABLED, AD_CONFIG } from '../../../config/adsConfig';
import { useAuth } from '../../../context/AuthContext';

interface AdsterraNativeBannerProps {
  className?: string;
  title?: string;
  dismissible?: boolean;
}

/**
 * Adsterra Native Banner Component
 * Renders the native banner container and dynamically loads the Adsterra script.
 * Automatically disabled & cleaned up for verified Royal VIP accounts.
 */
export const AdsterraNativeBanner: React.FC<AdsterraNativeBannerProps> = ({
  className = '',
  title = 'Sponsored Recommendations',
  dismissible = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const { isAdFree } = useAuth();

  useEffect(() => {
    const { script: scriptSrc, containerId } = AD_CONFIG.adsterra.nativeBanner;
    const oldScript = document.getElementById(`dm-native-script-${containerId}`);

    if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || dismissed || isAdFree) {
      if (oldScript) oldScript.remove();
      document.querySelectorAll('script[src*="bauval"]').forEach(el => {
        if (el.getAttribute('src')?.includes(containerId.replace('container-', ''))) el.remove();
      });
      return;
    }

    // Check if container exists in DOM
    const targetContainer = document.getElementById(containerId);
    if (!targetContainer) return;

    // Remove any previously appended script tag to allow clean re-execution on page navigation
    if (oldScript) {
      oldScript.remove();
    }

    const script = document.createElement('script');
    script.id = `dm-native-script-${containerId}`;
    script.src = scriptSrc;
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');

    // Append script to container parent or document body
    if (containerRef.current) {
      containerRef.current.appendChild(script);
    } else {
      document.body.appendChild(script);
    }

    return () => {
      const scriptToRemove = document.getElementById(`dm-native-script-${containerId}`);
      if (scriptToRemove) {
        scriptToRemove.remove();
      }
    };
  }, [dismissed, isAdFree]);

  if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || dismissed || isAdFree) return null;

  const { containerId } = AD_CONFIG.adsterra.nativeBanner;

  return (
    <div
      ref={containerRef}
      className={`w-full my-6 p-4 rounded-2xl bg-[#121218]/80 border border-white/[0.08] shadow-xl overflow-hidden group transition-all duration-300 hover:border-white/15 ${className}`}
    >
      <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/[0.06] gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#F01428] animate-pulse shrink-0" />
          <span className="text-xs font-bold text-white uppercase tracking-wider font-heading truncate">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-[#9E9EB2] bg-white/5 px-2 py-0.5 rounded font-mono">
            Sponsored
          </span>
          {dismissible && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Cut / Close native ad"
              title="Close Ad"
              className="w-6 h-6 rounded-lg bg-white/5 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-[140px] flex items-center justify-center w-full overflow-hidden">
        {/* Adsterra Native Banner Target Container */}
        <div id={containerId} className="w-full" />
      </div>
    </div>
  );
};

export default AdsterraNativeBanner;
