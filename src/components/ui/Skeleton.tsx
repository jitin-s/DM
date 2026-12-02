import React from 'react';

export const CardSkeleton: React.FC = () => (
  <div className="flex flex-col animate-pulse">
    <div className="aspect-[2/3] w-full rounded-xl bg-[#14141D] border border-white/[0.06] relative overflow-hidden">
      <div className="absolute top-2 left-2 w-10 h-4 rounded bg-white/10" />
      <div className="absolute top-2 right-2 w-9 h-4 rounded bg-white/10" />
      <div className="absolute bottom-2 left-2 flex gap-1">
        <div className="w-10 h-4 rounded bg-white/10" />
        <div className="w-8 h-4 rounded bg-white/5" />
      </div>
    </div>
    <div className="pt-2 space-y-1.5">
      <div className="h-3.5 bg-white/10 rounded w-5/6" />
      <div className="h-2.5 bg-white/5 rounded w-3/5" />
      <div className="flex justify-between items-center pt-0.5">
        <div className="h-2.5 bg-white/5 rounded w-1/3" />
        <div className="h-2.5 bg-white/5 rounded w-1/4" />
      </div>
    </div>
  </div>
);

export const HeroSkeleton: React.FC = () => (
  <div className="w-full min-h-[68vh] sm:min-h-[72vh] lg:min-h-[78vh] bg-[#08080A] flex items-end pb-10 sm:pb-14 pt-24 px-4 sm:px-6 lg:px-8 border-b border-white/5 animate-pulse">
    <div className="max-w-[1440px] mx-auto w-full">
      <div className="max-w-2xl lg:max-w-3xl space-y-4">
        <div className="flex gap-2">
          <div className="w-28 h-6 rounded bg-[#F01428]/30" />
          <div className="w-14 h-6 rounded bg-white/10" />
          <div className="w-16 h-6 rounded bg-white/10" />
        </div>
        <div className="w-48 h-4 rounded bg-white/10" />
        <div className="w-3/4 h-11 sm:h-14 rounded-lg bg-white/10" />
        <div className="w-full h-14 rounded-lg bg-white/5" />
        <div className="flex gap-3 pt-1">
          <div className="w-36 h-11 rounded-lg bg-[#F01428]/35" />
          <div className="w-36 h-11 rounded-lg bg-white/10" />
        </div>
      </div>
    </div>
  </div>
);

export const AnimeDetailsSkeleton: React.FC = () => (
  <div className="min-h-screen pb-20 animate-pulse">
    {/* Banner Skeleton */}
    <div className="relative w-full h-[55vh] md:h-[65vh] bg-[#101018]">
      <div className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/60 to-transparent" />
    </div>

    {/* Floating Content Skeleton */}
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-44 sm:-mt-56 relative z-10">
      <div className="h-4 w-48 bg-white/10 rounded mb-4" />

      <div className="flex flex-col md:flex-row gap-8 items-start">
        {/* Poster Column Skeleton */}
        <div className="w-48 sm:w-60 md:w-64 shrink-0 mx-auto md:mx-0 space-y-3">
          <div className="aspect-[2/3] w-full rounded-2xl bg-[#15151E] border border-white/10" />
          <div className="h-12 w-full rounded-xl bg-[#F01428]/25" />
          <div className="h-11 w-full rounded-xl bg-white/10" />
        </div>

        {/* Details Right Skeleton */}
        <div className="flex-1 w-full space-y-4">
          <div className="h-4 w-56 bg-white/10 rounded" />
          <div className="h-10 sm:h-12 w-3/4 bg-white/10 rounded-lg" />
          <div className="flex gap-2">
            <div className="h-7 w-20 bg-white/10 rounded-lg" />
            <div className="h-7 w-24 bg-white/10 rounded-lg" />
            <div className="h-7 w-20 bg-white/5 rounded-lg" />
          </div>
          <div className="flex gap-2">
            <div className="h-6 w-16 bg-white/5 rounded-md" />
            <div className="h-6 w-20 bg-white/5 rounded-md" />
            <div className="h-6 w-16 bg-white/5 rounded-md" />
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-4 w-full bg-white/5 rounded" />
            <div className="h-4 w-11/12 bg-white/5 rounded" />
            <div className="h-4 w-4/5 bg-white/5 rounded" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-[#121218] border border-white/[0.06]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-16 bg-white/5 rounded" />
                <div className="h-4 w-24 bg-white/10 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs & Episode Grid Skeleton */}
      <div className="mt-12 space-y-6">
        <div className="flex gap-6 border-b border-white/[0.08] pb-3">
          <div className="h-5 w-28 bg-white/10 rounded" />
          <div className="h-5 w-32 bg-white/5 rounded" />
          <div className="h-5 w-28 bg-white/5 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[#13131B] border border-white/[0.06]" />
          ))}
        </div>
      </div>
    </div>
  </div>
);

export const WatchPageSkeleton: React.FC = () => (
  <div className="min-h-screen pt-20 sm:pt-24 pb-20 bg-[#08080A] animate-pulse">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex justify-between items-center mb-4">
        <div className="h-4 w-64 bg-white/10 rounded" />
        <div className="h-7 w-28 bg-white/10 rounded-md" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Player + Controls Skeleton */}
        <div className="lg:col-span-2 space-y-4">
          <div className="aspect-video w-full rounded-2xl bg-[#111118] border border-white/10 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full border-2 border-[#F01428]/30 border-t-[#F01428] animate-spin" />
          </div>
          <div className="p-4 rounded-2xl bg-[#121218] border border-white/[0.08] space-y-3">
            <div className="h-5 w-2/3 bg-white/10 rounded" />
            <div className="flex gap-2">
              <div className="h-8 w-20 bg-white/10 rounded-lg" />
              <div className="h-8 w-20 bg-white/10 rounded-lg" />
              <div className="h-8 w-24 bg-white/5 rounded-lg" />
            </div>
            <div className="flex gap-2 pt-2 border-t border-white/[0.06]">
              <div className="h-8 w-28 bg-white/10 rounded-lg" />
              <div className="h-8 w-28 bg-white/10 rounded-lg" />
              <div className="h-8 w-28 bg-white/10 rounded-lg" />
            </div>
          </div>
        </div>

        {/* Right Episode List Skeleton */}
        <div className="space-y-4">
          <div className="bg-[#121218] border border-white/[0.08] rounded-2xl p-4 h-[600px] space-y-3">
            <div className="h-5 w-36 bg-white/10 rounded" />
            <div className="h-8 w-full bg-[#1C1C26] rounded-lg" />
            <div className="space-y-2.5 pt-1">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="h-14 w-full rounded-xl bg-[#171721] border border-white/5" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const CatalogPageSkeleton: React.FC = () => (
  <div className="pt-20 sm:pt-24 pb-16 min-h-screen animate-pulse">
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="h-4 w-40 bg-white/10 rounded" />
      <div className="h-10 w-64 bg-white/10 rounded-lg" />
      <div className="h-32 w-full bg-[#111118] border border-white/[0.06] rounded-2xl" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
        {Array.from({ length: 12 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  </div>
);
