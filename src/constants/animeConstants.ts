export const GENRES_LIST = [
  { name: 'Action', count: 1420, icon: 'Flame', color: '#EF4444', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg' },
  { name: 'Adventure', count: 980, icon: 'Compass', color: '#F97316', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg' },
  { name: 'Fantasy', count: 1250, icon: 'Sparkles', color: '#A855F7', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg' },
  { name: 'Supernatural', count: 870, icon: 'Ghost', color: '#E50914', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg' },
  { name: 'Sci-Fi', count: 640, icon: 'Cpu', color: '#06B6D4', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/n9253-JIhmKgBKsWUN.jpg' },
  { name: 'Romance', count: 890, icon: 'Heart', color: '#EC4899', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/20954-f30bHMXa5Qoe.jpg' },
  { name: 'Comedy', count: 1100, icon: 'Smile', color: '#EAB308', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21459-yeVkolGKdGUV.jpg' },
  { name: 'Drama', count: 920, icon: 'Mask', color: '#8B5CF6', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg' },
  { name: 'Sports', count: 430, icon: 'Trophy', color: '#10B981', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/20464-PpYjO9cPN1gs.jpg' },
  { name: 'Horror', count: 320, icon: 'Skull', color: '#DC2626', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/127230-o8IRwCGVr9KW.jpg' },
  { name: 'Mystery', count: 510, icon: 'Eye', color: '#6366F1', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1535.jpg' },
  { name: 'Slice of Life', count: 680, icon: 'Coffee', color: '#14B8A6', banner: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21087-sHb9zUZFsHe1.jpg' },
];

// Official AniList top-level Genres + Popular Themes/Demographics (supported via genre_in / tag_in)
export const ALL_ANIME_GENRES: Array<{ name: string; color: string; isTag?: boolean }> = [
  { name: 'Action', color: '#EF4444' },
  { name: 'Adventure', color: '#F97316' },
  { name: 'Comedy', color: '#EAB308' },
  { name: 'Drama', color: '#A855F7' },
  { name: 'Fantasy', color: '#8B5CF6' },
  { name: 'Romance', color: '#EC4899' },
  { name: 'Horror', color: '#DC2626' },
  { name: 'Mystery', color: '#6366F1' },
  { name: 'Psychological', color: '#F43F5E' },
  { name: 'Thriller', color: '#E11D48' },
  { name: 'Sci-Fi', color: '#06B6D4' },
  { name: 'Slice of Life', color: '#14B8A6' },
  { name: 'Sports', color: '#10B981' },
  { name: 'Supernatural', color: '#F01428' },
  { name: 'Mecha', color: '#3B82F6' },
  { name: 'Music', color: '#D946EF' },
  { name: 'Mahou Shoujo', color: '#FB7185' },
  { name: 'Ecchi', color: '#F472B6' },
  // Themes & Demographics (mapped cleanly to AniList tags on backend)
  { name: 'Isekai', color: '#C084FC', isTag: true },
  { name: 'Martial Arts', color: '#FB923C', isTag: true },
  { name: 'Historical', color: '#D97706', isTag: true },
  { name: 'School', color: '#38BDF8', isTag: true },
  { name: 'Shounen', color: '#F87171', isTag: true },
  { name: 'Shoujo', color: '#F472B6', isTag: true },
  { name: 'Seinen', color: '#94A3B8', isTag: true },
  { name: 'Josei', color: '#E879F9', isTag: true },
  { name: 'Reincarnation', color: '#A78BFA', isTag: true },
  { name: 'Super Power', color: '#FBBF24', isTag: true },
  { name: 'Magic', color: '#818CF8', isTag: true },
  { name: 'Demons', color: '#EF4444', isTag: true },
  { name: 'Vampire', color: '#BE123C', isTag: true },
  { name: 'Military', color: '#64748B', isTag: true },
  { name: 'Survival', color: '#22C55E', isTag: true },
  { name: 'Detective', color: '#60A5FA', isTag: true },
  { name: 'Time Manipulation', color: '#2DD4BF', isTag: true },
  { name: 'Video Games', color: '#34D399', isTag: true },
  { name: 'Space', color: '#38BDF8', isTag: true },
  { name: 'Samurai', color: '#F97316', isTag: true },
  { name: 'Cyberpunk', color: '#06B6D4', isTag: true },
];

export const AZ_LETTERS = [
  'All', '0-9',
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
];

export function getScheduleDays() {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const shortDays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const now = new Date();
  const currentDayIndex = now.getDay();

  return days.map((dayName, idx) => {
    const diff = idx - currentDayIndex;
    const targetDate = new Date();
    targetDate.setDate(now.getDate() + diff);

    return {
      dayIndex: idx,
      dayName,
      shortName: shortDays[idx],
      isToday: idx === currentDayIndex,
      dateStr: targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    };
  });
}
