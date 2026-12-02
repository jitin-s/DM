import React, { useEffect } from 'react';
import { ADS_ENABLED, AD_CONFIG } from '../../../config/adsConfig';

const NAVBAR_CLEARANCE_PX = 76;

function shiftTopFixedElementBelowNavbar(el: HTMLElement) {
  try {
    if (!el || el.id === 'root' || el.closest('#root')) return;
    const style = window.getComputedStyle(el);
    if (style.position !== 'fixed') return;

    const rect = el.getBoundingClientRect();
    // Target injected small top-bar/corner ad overlays positioned inside the top navbar zone
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.height < 360 &&
      rect.top < NAVBAR_CLEARANCE_PX &&
      rect.bottom < window.innerHeight * 0.65
    ) {
      el.style.setProperty('top', `${NAVBAR_CLEARANCE_PX}px`, 'important');
      el.style.setProperty('bottom', 'auto', 'important');
      el.style.setProperty('max-width', 'calc(100vw - 16px)', 'important');
      el.style.setProperty('z-index', '35', 'important');
    }
  } catch {
    // Ignore cross-origin / detached DOM read errors safely
  }
}

function adjustAdsterraSocialBarNodes() {
  if (typeof document === 'undefined') return;
  const children = Array.from(document.body.children);
  for (const child of children) {
    if (!(child instanceof HTMLElement) || child.id === 'root') continue;
    shiftTopFixedElementBelowNavbar(child);

    // Check immediate descendants and open shadow roots used by Adsterra Social Bar wrappers
    if (child.shadowRoot) {
      child.shadowRoot.querySelectorAll('*').forEach(node => {
        if (node instanceof HTMLElement) shiftTopFixedElementBelowNavbar(node);
      });
    }
    child.querySelectorAll('div, iframe, aside, section').forEach(node => {
      if (node instanceof HTMLElement) shiftTopFixedElementBelowNavbar(node);
    });
  }
}

/**
 * Adsterra Social Bar Component
 * Ensures the Social Bar script is loaded once and keeps any top-right floating
 * banner pushed below the fixed Navbar so it never covers navigation links.
 */
export const AdsterraSocialBar: React.FC = () => {
  useEffect(() => {
    if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled) return;

    const scriptSrc = AD_CONFIG.adsterra.socialBarScript;
    const existingScript = document.querySelector(`script[src="${scriptSrc}"]`);

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = scriptSrc;
      script.setAttribute('data-cfasync', 'false');
      script.async = true;
      document.body.appendChild(script);
    }

    adjustAdsterraSocialBarNodes();

    const observer = new MutationObserver(() => {
      adjustAdsterraSocialBarNodes();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: false,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });

    const interval = window.setInterval(adjustAdsterraSocialBarNodes, 1200);
    window.addEventListener('resize', adjustAdsterraSocialBarNodes, { passive: true });

    return () => {
      observer.disconnect();
      window.clearInterval(interval);
      window.removeEventListener('resize', adjustAdsterraSocialBarNodes);
    };
  }, []);

  return null;
};

export default AdsterraSocialBar;
