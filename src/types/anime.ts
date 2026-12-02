export type AnimeFormat = 'TV' | 'MOVIE' | 'OVA' | 'ONA' | 'SPECIAL';
export type AnimeStatus = 'RELEASING' | 'FINISHED' | 'NOT_YET_RELEASED';
export type AnimeSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';

export interface AnimeTitle {
  romaji: string;
  english: string;
  native: string;
  alternative?: string[];
}

export interface AnimeImage {
  extraLarge: string;
  large: string;
  medium: string;
  color?: string;
}

export interface AnimeEpisode {
  id: string;
  number: number;
  title: string;
  japaneseTitle?: string | null;
  hasRealTitle?: boolean;
  isGenericTitle?: boolean;
  thumbnail: string;
  duration: string;
  airDate: string;
  filler?: boolean;
  recap?: boolean;
  metadataSource?: string;
  subAvailable: boolean;
  dubAvailable: boolean;
  description?: string;
}

export interface AnimeCharacterVoiceActor {
  id?: string;
  anilistId?: number | null;
  malId?: number | null;
  name: string | null;
  nativeName?: string | null;
  language: string | null;
  image: string | null;
  roleNotes?: string | null;
  dubGroup?: string | null;
}

export interface AnimeCharacter {
  id: string;
  anilistId?: number | null;
  malId?: number | null;
  name: string;
  nativeName?: string | null;
  alternativeNames?: string[];
  role: string;
  image: string | null;
  description?: string | null;
  gender?: string | null;
  age?: string | null;
  favourites?: number;
  voiceActor: AnimeCharacterVoiceActor;
  voiceActors?: AnimeCharacterVoiceActor[];
}

export interface AnimeCastPageResponse {
  animeId: string;
  anilistId: number | null;
  characters: AnimeCharacter[];
  pageInfo: {
    total: number;
    currentPage: number;
    lastPage: number;
    hasNextPage: boolean;
    perPage: number;
  };
  availableLanguages: string[];
}

export interface EpisodeCastMember {
  id: string;
  characterId: string | null;
  characterName: string;
  characterImage: string | null;
  characterDescription: string | null;
  role: string;
  voiceActorId: string | null;
  voiceActorName: string;
  voiceActorImage: string | null;
  voiceLanguage: string;
}

export interface EpisodeCastResponse {
  animeId: string;
  episodeNumber: number;
  episodeCastAvailable: boolean;
  source: string | null;
  episodeInfo: {
    number: number;
    title: string | null;
    japaneseTitle: string | null;
    airDate: string | null;
    synopsis: string | null;
    runtime: number | null;
  };
  episodeCast: EpisodeCastMember[];
}

export interface CharacterDetailsProfile {
  id: string;
  source: 'ANILIST' | 'JIKAN';
  name: string;
  nativeName: string | null;
  alternativeNames: string[];
  spoilerNames: string[];
  image: string | null;
  description: string | null;
  gender: string | null;
  age: string | null;
  dateOfBirth: string | null;
  bloodType: string | null;
  favourites: number | null;
  voiceActors: Array<AnimeCharacterVoiceActor & { animeTitle?: string; animeId?: string }>;
  animeAppearances: Array<{
    id: string;
    anilistId: number | null;
    malId: number | null;
    title: string;
    coverImage: string | null;
    format: string | null;
    year: number | null;
    characterRole: string;
    voiceActors: AnimeCharacterVoiceActor[];
  }>;
  relationships: Array<{
    characterId: string;
    name: string;
    relationNote: string;
  }>;
}

export interface VoiceActorDetailsProfile {
  id: string;
  source: 'ANILIST' | 'JIKAN';
  name: string;
  nativeName: string | null;
  alternativeNames: string[];
  language: string | null;
  image: string | null;
  description: string | null;
  primaryOccupations: string[];
  gender: string | null;
  homeTown: string | null;
  dateOfBirth: string | null;
  yearsActive: number[];
  favourites: number | null;
  rolesInContextAnime: Array<{
    characterId: string;
    characterName: string;
    characterNativeName: string | null;
    characterImage: string | null;
    role: string;
    animeId: string;
    animeTitle: string;
  }>;
  animeRoles: Array<{
    characterId: string;
    characterName: string;
    characterNativeName: string | null;
    characterImage: string | null;
    role: string;
    animeId: string;
    animeTitle: string;
    animeCoverImage: string | null;
    animeFormat: string | null;
    animeYear: number | null;
  }>;
}

export interface AnimeItem {
  id: string;
  dbId?: string;
  anilistId?: number;
  malId?: number | null;
  title: AnimeTitle;
  coverImage: AnimeImage;
  bannerImage: string;
  format: AnimeFormat;
  status: AnimeStatus;
  description: string;
  year: number;
  season?: AnimeSeason;
  episodes: number;
  duration: number; // in mins
  countryOfOrigin?: string;
  rating: number; // 0 - 10
  ratingCount?: number;
  scorePercent?: number; // e.g. 89%
  anilistScore?: number | null;
  malScore?: number | null;
  popularity: number;
  genres: string[];
  studios: string[];
  ageRating: string; // e.g. PG-13, TV-MA
  latestEpisode?: number;
  subAvailable: boolean;
  dubAvailable: boolean;
  isTrending?: boolean;
  isPopular?: boolean;
  isTopRated?: boolean;
  isUpcoming?: boolean;
  isRecentlyUpdated?: boolean;
  isHindiDubbed?: boolean;
  isEnglishDubbed?: boolean;
  ranking?: number;
  releaseSchedule?: {
    dayOfWeek: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    time: string; // "18:30"
    airingDate?: string;
  };
  episodesList: AnimeEpisode[];
  characters?: AnimeCharacter[];
  trailerUrl?: string;
  synonyms?: string[];
  nextAiring?: {
    airingAt: number;
    timeUntilAiring: number;
    episode: number;
  };
  recommendations?: AnimeItem[];
  relations?: AnimeRelation[];
}

export interface AnimeRelation {
  id: string;
  anilistId?: number;
  malId?: number | null;
  title: string;
  relationType: string;
  format: AnimeFormat | string;
  coverImage: string;
  bannerImage?: string;
  status?: string;
  episodes?: number | null;
  year?: number | null;
}

export interface ScheduleDay {
  dayName: string;
  shortName: string;
  dayIndex: number;
  isToday: boolean;
  dateStr: string;
}
