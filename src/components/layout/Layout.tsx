import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../navigation/Navbar';
import { Footer } from '../footer/Footer';
import { SearchModal } from '../search/SearchModal';
import { TopProgressBar } from '../navigation/TopProgressBar';
import { DemonPageLoader } from '../common/DemonPageLoader';
import { useNavigationLoading } from '../../context/NavigationLoadingContext';
import { AdsterraPopupModal, AdsterraFloatingPopup } from '../ads/adsterra';

export const Layout: React.FC = () => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const location = useLocation();
  const { isLoading: isNavLoading, loadingMessage, loadingSubMessage } = useNavigationLoading();

  return (
    <div className="min-h-screen flex flex-col bg-[#08080A] text-[#F4F4F7]">
      <TopProgressBar />
      <Navbar onOpenSearch={() => setIsSearchOpen(true)} />

      {/* Atmospheric Demon Realm Loading Page on explicit Card / Episode Click */}
      {isNavLoading && (
        <DemonPageLoader
          fullScreen={true}
          message={loadingMessage}
          subMessage={loadingSubMessage}
          destination={location.pathname + location.search}
        />
      )}

      <main className="flex-1">
        <Outlet />
      </main>

      <Footer />
      <SearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      <AdsterraPopupModal />
      <AdsterraFloatingPopup />
    </div>
  );
};
