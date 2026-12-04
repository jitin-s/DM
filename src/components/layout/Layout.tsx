import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { X, AlertCircle } from 'lucide-react';
import { Navbar } from '../navigation/Navbar';
import { Footer } from '../footer/Footer';
import { SearchModal } from '../search/SearchModal';
import { TopProgressBar } from '../navigation/TopProgressBar';
import { AdsterraPopupModal, AdsterraFloatingPopup, AdsterraSocialBar } from '../ads/adsterra';
import { AuthModal } from '../auth/AuthModal';
import { ProfileModal } from '../auth/ProfileModal';
import { useAuth } from '../../context/AuthContext';

export const Layout: React.FC = () => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { accountRemovedNotice, dismissAccountRemovedNotice } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F4F4F7]">
      <TopProgressBar />
      <Navbar onOpenSearch={() => setIsSearchOpen(true)} />

      {accountRemovedNotice && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[2147483641] w-[92vw] max-w-lg px-4 py-3 rounded-xl bg-[#18121B] border border-amber-500/40 shadow-2xl flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-100 animate-fade-in"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{accountRemovedNotice}</span>
          </div>
          <button
            type="button"
            onClick={dismissAccountRemovedNotice}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg hover:bg-white/10 text-[#9E9EB2] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1 min-w-0 overflow-x-clip">
        <Outlet />
      </main>

      <Footer />
      <SearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <AuthModal />
      <ProfileModal />
      <AdsterraSocialBar />
      <AdsterraPopupModal />
      <AdsterraFloatingPopup />
    </div>
  );
};
