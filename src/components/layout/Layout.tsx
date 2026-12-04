import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../navigation/Navbar';
import { Footer } from '../footer/Footer';
import { SearchModal } from '../search/SearchModal';
import { TopProgressBar } from '../navigation/TopProgressBar';
import { AdsterraPopupModal, AdsterraFloatingPopup, AdsterraSocialBar } from '../ads/adsterra';
import { AuthModal } from '../auth/AuthModal';
import { ProfileModal } from '../auth/ProfileModal';

export const Layout: React.FC = () => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F4F4F7]">
      <TopProgressBar />
      <Navbar onOpenSearch={() => setIsSearchOpen(true)} />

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
