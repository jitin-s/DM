import React, { useEffect } from 'react';
import { ADS_ENABLED, AD_CONFIG } from '../../../config/adsConfig';
import { useAuth } from '../../../context/AuthContext';

const NAVBAR_CLEARANCE_PX = 84;

function purgeInjectedSocialBarNodes(scriptSrc: string) {
  if (typeof document === 'undefined') return;
  document
    .querySelectorAll(
      `script[src="${scriptSrc}"], script[src*="bauval"], script[src*="araplhn"], iframe[src*="bauval"], iframe[src*="araplhn"]`
    )
    .forEach(el => el.remove());

  // Remove any fixed/floating ad containers injected directly into document.body outside #root
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement) || child.id === 'root') continue;
    const tag = child.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'link' || tag === 'noscript') continue;
    if (child.getAttribute('data-dm-keep') === 'true') continue;
    try {
      const style = window.getComputedStyle(child);
      if (
        style.position === 'fixed' ||
        child.innerHTML.includes('bauval') ||
        child.innerHTML.includes('araplhn') ||
        child.shadowRoot
      ) {
        child.remove();
      }
    } catch {
      // Ignore DOM inspection errors
    }
  }
}

function shiftTopFixedElementBelowNavbar(el: HTMLElement) {
  try {
    if (!el || el.id === 'root' || el.closest('#root')) return;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    const isHugeTransparentWrapper =
      rect.width > window.innerWidth * 0.65 &&
      rect.height > window.innerHeight * 0.65;

    if (isHugeTransparentWrapper && style.backgroundColor === 'rgba(0, 0, 0, 0)') {
      el.style.setProperty('pointer-events', 'none', 'important');
    }

    if (style.position === 'fixed' || style.position === 'sticky' || rect.top < NAVBAR_CLEARANCE_PX) {
      el.style.setProperty('top', `${NAVBAR_CLEARANCE_PX}px`, 'important');
      el.style.setProperty('bottom', 'auto', 'important');
      el.style.setProperty('max-width', 'calc(100vw - 16px)', 'important');
      el.style.setProperty('max-height', `calc(100vh - ${NAVBAR_CLEARANCE_PX + 12}px)`, 'important');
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
    const tag = child.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'link' || tag === 'noscript') continue;

    shiftTopFixedElementBelowNavbar(child);

    // Check immediate descendants and open shadow roots used by Adsterra Social Bar wrappers
    if (child.shadowRoot) {
      child.shadowRoot.querySelectorAll('*').forEach(node => {
        if (node instanceof HTMLElement) shiftTopFixedElementBelowNavbar(node);
      });
    }
    child.querySelectorAll('div, iframe, aside, section, a').forEach(node => {
      if (node instanceof HTMLElement) shiftTopFixedElementBelowNavbar(node);
    });
  }
}

/**
 * Adsterra Social Bar Component
 * Ensures the Social Bar script is loaded once and keeps any top-right floating
 * banner & invisible hitbox pushed cleanly below the fixed Navbar so it never
 * overlaps or blocks navigation clicks.
 */
export const AdsterraSocialBar: React.FC = () => {
  const { isAdFree } = useAuth();

  useEffect(() => {
    const scriptSrc = AD_CONFIG.adsterra.socialBarScript;
    if (!ADS_ENABLED || !AD_CONFIG.adsterra?.enabled || isAdFree) {
      purgeInjectedSocialBarNodes(scriptSrc);
      return;
    }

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

    const interval = window.setInterval(adjustAdsterraSocialBarNodes, 800);
    window.addEventListener('resize', adjustAdsterraSocialBarNodes, { passive: true });

    return () => {
      observer.disconnect();
      window.clearInterval(interval);
      window.removeEventListener('resize', adjustAdsterraSocialBarNodes);
    };
  }, [isAdFree]);

  return null;
};

export default AdsterraSocialBar;
