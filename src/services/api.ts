import {
  AnimeItem,
  AnimeCharacter,
  AnimeCastPageResponse,
  EpisodeCastResponse,
  CharacterDetailsProfile,
  VoiceActorDetailsProfile,
} from '../types/anime';
import { getSupabaseClient } from '../lib/supabaseClient';

const API_BASE = '/api';

function getAuthHeaders() {
  const token = localStorage.getItem('devilmotion_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function getAdminAuthHeaders() {
  let token = '';
  try {
    const client = await getSupabaseClient();
    const { data } = (await client?.auth.getSession()) || {};
    if (data?.session?.access_token) {
      token = data.session.access_token;
    }
  } catch {
    // Fall back to legacy token cleanly
  }
  if (!token) {
    token = localStorage.getItem('devilmotion_token') || '';
  }
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    return res;
  } catch (err: any) {
    clearTimeout(timeoutId);
    throw err;
  }
}

// High-Performance In-Memory Client Cache, Summary Store & Request Deduplication
const inFlightRequests = new Map<string, Promise<any>>();
const clientCache = new Map<string, { data: any; expiresAt: number }>();
const animeSummaryCache = new Map<string, AnimeItem>();
const routeChunkPrefetched = new Set<string>();

function primeAnimeItem(item: any) {
  if (!item || typeof item !== 'object') return;
  if (item.id && item.title) {
    animeSummaryCache.set(String(item.id), item);
  }
  if (item.anilistId && item.title) {
    animeSummaryCache.set(String(item.anilistId), item);
  }
}

function primeFromPayload(payload: any) {
  if (!payload || typeof payload !== 'object') return;
  if (Array.isArray(payload.items)) {
    payload.items.forEach(primeAnimeItem);
  }
  if (payload.anime) {
    primeAnimeItem(payload.anime);
  }
  if (Array.isArray(payload.schedules)) {
    payload.schedules.forEach((s: any) => s?.anime && primeAnimeItem(s.anime));
  }
}

async function cachedFetchJson<T>(url: string, ttlSeconds = 60, bypassCache = false): Promise<T> {
  const now = Date.now();
  if (!bypassCache) {
    const cached = clientCache.get(url);
    if (cached && now < cached.expiresAt) {
      return cached.data;
    }
  }

  // Deduplicate simultaneous identical requests
  if (!bypassCache && inFlightRequests.has(url)) {
    return inFlightRequests.get(url) as Promise<T>;
  }

  const promise = (async () => {
    try {
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data = await res.json();
      primeFromPayload(data);
      // Do not cache failed/unavailable stream responses
      const isFailedStream = data?.stream && !data.stream.available && !data.stream.embedUrl;
      if (!isFailedStream) {
        clientCache.set(url, { data, expiresAt: Date.now() + ttlSeconds * 1000 });
      }
      return data;
    } finally {
      inFlightRequests.delete(url);
    }
  })();

  if (!bypassCache) {
    inFlightRequests.set(url, promise);
  }
  return promise;
}

export const api = {
  // --- ANIME QUERIES ---
  async getTrending(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/trending?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch trending anime, returning empty list:', err);
      return [];
    }
  },

  async getPopular(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/popular?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch popular anime, returning empty list:', err);
      return [];
    }
  },

  async getTopRated(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/top-rated?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch top-rated anime, returning empty list:', err);
      return [];
    }
  },

  async getAiring(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/airing?page=${page}&perPage=${perPage}`, 120);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch airing anime, returning empty list:', err);
      return [];
    }
  },

  async getUpcoming(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/upcoming?page=${page}&perPage=${perPage}`, 300);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch upcoming anime, returning empty list:', err);
      return [];
    }
  },

  async getMovies(
    page = 1,
    perPage = 24,
    sort = 'popular',
    genre?: string
  ): Promise<{ items: AnimeItem[]; total: number; hasNextPage: boolean }> {
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        perPage: String(perPage),
        sort,
      });
      if (genre && genre !== 'ALL') queryParams.set('genre', genre);
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/movies?${queryParams.toString()}`, 300);
      return {
        items: Array.isArray(data.items) ? data.items : [],
        total: data.total || 0,
        hasNextPage: Boolean(data.hasNextPage),
      };
    } catch (err) {
      console.warn('Failed to fetch movies, returning empty list:', err);
      return { items: [], total: 0, hasNextPage: false };
    }
  },

  async getMostFavorite(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/most-favorite?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch most favorite anime:', err);
      return [];
    }
  },

  async getLatestCompleted(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/latest-completed?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch latest completed anime:', err);
      return [];
    }
  },

  async getRecentlyAdded(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/recently-added?page=${page}&perPage=${perPage}`, 180);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch recently added anime:', err);
      return [];
    }
  },

  async getRandomAnime(): Promise<AnimeItem | null> {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/anime/random?_=${Date.now()}`, {}, 8000);
      if (!res.ok) throw new Error('Random fetch failed');
      const data = await res.json();
      return data.anime || null;
    } catch (err) {
      console.warn('Failed to fetch random anime:', err);
      return null;
    }
  },

  async getHindiDubbed(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/dubbed/hindi?page=${page}&perPage=${perPage}`, 300);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch Hindi dubbed anime, returning empty list:', err);
      return [];
    }
  },

  async getEnglishDubbed(page = 1, perPage = 18): Promise<AnimeItem[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/dubbed/english?page=${page}&perPage=${perPage}`, 300);
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('Failed to fetch English dubbed anime, returning empty list:', err);
      return [];
    }
  },

  async getByGenre(
    genre: string,
    page = 1,
    perPage = 24,
    sort = 'popular'
  ): Promise<{ items: AnimeItem[]; total: number; hasNextPage: boolean }> {
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        perPage: String(perPage),
        sort,
      });
      const data = await cachedFetchJson<any>(
        `${API_BASE}/anime/genre/${encodeURIComponent(genre)}?${queryParams.toString()}`,
        180
      );
      return {
        items: Array.isArray(data.items) ? data.items : [],
        total: data.total || 0,
        hasNextPage: Boolean(data.hasNextPage),
      };
    } catch (err) {
      console.warn(`Failed to fetch anime for genre ${genre}:`, err);
      return { items: [], total: 0, hasNextPage: false };
    }
  },

  async searchAnime(params: {
    q?: string;
    genre?: string;
    genres?: string[];
    format?: string;
    status?: string;
    country?: string;
    year?: number;
    startYear?: number;
    endYear?: number;
    minScore?: number;
    season?: string;
    language?: string;
    az?: string;
    sort?: string;
    page?: number;
    perPage?: number;
  }): Promise<{ items: AnimeItem[]; total: number; hasNextPage: boolean }> {
    try {
      const queryParams = new URLSearchParams();
      if (params.q) queryParams.set('q', params.q);
      if (params.genre) queryParams.set('genre', params.genre);
      if (params.genres && params.genres.length > 0) queryParams.set('genres', params.genres.join(','));
      if (params.format) queryParams.set('format', params.format);
      if (params.status) queryParams.set('status', params.status);
      if (params.country) queryParams.set('country', params.country);
      if (params.year) queryParams.set('year', params.year.toString());
      if (params.startYear) queryParams.set('startYear', params.startYear.toString());
      if (params.endYear) queryParams.set('endYear', params.endYear.toString());
      if (params.minScore) queryParams.set('minScore', params.minScore.toString());
      if (params.season) queryParams.set('season', params.season);
      if (params.language) queryParams.set('language', params.language);
      if (params.az) queryParams.set('az', params.az);
      if (params.sort) queryParams.set('sort', params.sort);
      if (params.page) queryParams.set('page', params.page.toString());
      if (params.perPage) queryParams.set('perPage', params.perPage.toString());

      const data = await cachedFetchJson<any>(`${API_BASE}/anime/search?${queryParams.toString()}`, 60);
      return {
        items: Array.isArray(data.items) ? data.items : [],
        total: data.total || 0,
        hasNextPage: data.hasNextPage || false,
      };
    } catch (err) {
      console.warn('Failed to search anime:', err);
      return { items: [], total: 0, hasNextPage: false };
    }
  },

  async getAnimeDetails(id: string): Promise<AnimeItem | null> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/${encodeURIComponent(id)}`, 300);
      return data.anime || null;
    } catch (err: any) {
      console.warn(`Failed to fetch details for anime ${id}:`, err);
      throw err;
    }
  },

  async getAnimeCharacters(id: string): Promise<AnimeCharacter[]> {
    const res = await this.getAnimeCast(id, 1, 24);
    return res.characters;
  },

  async getAnimeCast(id: string, page = 1, perPage = 24): Promise<AnimeCastPageResponse> {
    try {
      const data = await cachedFetchJson<any>(
        `${API_BASE}/anime/${encodeURIComponent(id)}/characters?page=${page}&perPage=${perPage}`,
        600
      );
      return {
        animeId: data?.animeId || id,
        anilistId: data?.anilistId || null,
        characters: Array.isArray(data?.characters) ? data.characters : [],
        pageInfo: data?.pageInfo || {
          total: Array.isArray(data?.characters) ? data.characters.length : 0,
          currentPage: page,
          lastPage: 1,
          hasNextPage: false,
          perPage,
        },
        availableLanguages: Array.isArray(data?.availableLanguages) ? data.availableLanguages : [],
      };
    } catch {
      return {
        animeId: id,
        anilistId: null,
        characters: [],
        pageInfo: { total: 0, currentPage: page, lastPage: 1, hasNextPage: false, perPage },
        availableLanguages: [],
      };
    }
  },

  async getEpisodeCast(id: string, episodeNumber: number): Promise<EpisodeCastResponse> {
    try {
      const data = await cachedFetchJson<any>(
        `${API_BASE}/anime/${encodeURIComponent(id)}/episode/${episodeNumber}/cast`,
        600
      );
      return data as EpisodeCastResponse;
    } catch {
      return {
        animeId: id,
        episodeNumber,
        episodeCastAvailable: false,
        source: null,
        episodeInfo: {
          number: episodeNumber,
          title: null,
          japaneseTitle: null,
          airDate: null,
          synopsis: null,
          runtime: null,
        },
        episodeCast: [],
      };
    }
  },

  async getCharacterDetails(characterId: string): Promise<CharacterDetailsProfile | null> {
    try {
      const data = await cachedFetchJson<any>(
        `${API_BASE}/anime/character/${encodeURIComponent(characterId)}`,
        900
      );
      return data?.character || null;
    } catch {
      return null;
    }
  },

  async getVoiceActorDetails(staffId: string, contextAnimeId?: string): Promise<VoiceActorDetailsProfile | null> {
    try {
      const qs = contextAnimeId ? `?animeId=${encodeURIComponent(contextAnimeId)}` : '';
      const data = await cachedFetchJson<any>(
        `${API_BASE}/anime/voice-actor/${encodeURIComponent(staffId)}${qs}`,
        900
      );
      return data?.voiceActor || null;
    } catch {
      return null;
    }
  },

  // --- ACCOUNT-BASED SUPABASE EPISODE RATINGS (UUID Only — Zero IP Identity) ---
  async getEpisodeRatingStats(
    episodeId: string,
    accessToken?: string | null
  ): Promise<{
    episodeId: string;
    averageRating: number | null;
    totalRatings: number;
    hasRatings: boolean;
    userHasRated: boolean;
    userRating?: number | null;
    unavailable?: boolean;
  }> {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/episode-ratings?episodeId=${encodeURIComponent(episodeId)}`,
        {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
          cache: 'no-store',
        },
        8000
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      return {
        episodeId,
        averageRating: null,
        totalRatings: 0,
        hasRatings: false,
        userHasRated: false,
        userRating: null,
        unavailable: true,
      };
    }
  },

  async submitEpisodeRating(
    animeId: string,
    episodeId: string,
    rating: number,
    accessToken: string
  ): Promise<{
    success: boolean;
    code?: string;
    message: string;
    episodeId?: string;
    averageRating?: number | null;
    totalRatings?: number;
    hasRatings?: boolean;
    userHasRated?: boolean;
    userRating?: number | null;
  }> {
    const res = await fetchWithTimeout(
      `${API_BASE}/episode-ratings`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ animeId, episodeId, rating }),
      },
      10000
    );
    const data = await res.json().catch(() => ({
      success: false,
      message: 'Unexpected response from rating server.',
    }));
    return data;
  },

  async getAnimeEpisodes(id: string): Promise<any[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/${id}/episodes`, 180);
      return Array.isArray(data.episodes) ? data.episodes : [];
    } catch {
      return [];
    }
  },

  async getSchedule(): Promise<any[]> {
    try {
      const data = await cachedFetchJson<any>(`${API_BASE}/anime/schedule`, 300);
      return Array.isArray(data.schedules) ? data.schedules : [];
    } catch (err) {
      console.warn('Failed to fetch airing schedule:', err);
      return [];
    }
  },

  // --- STREAM RESOLUTION (Multi-Provider Real-Time Engine) ---
  async getStreamAvailability(animeId: string, episodeNumber = 1): Promise<{
    animeId: string;
    anilistId: number;
    episode: number;
    availableAudios: ('sub' | 'dub' | 'hindi')[];
    languageStatus: {
      sub: 'available' | 'checking' | 'unavailable';
      dub: 'available' | 'checking' | 'unavailable';
      hindi: 'available' | 'checking' | 'unavailable';
    };
    hasHindi: boolean;
    hasDub: boolean;
    hasSub: boolean;
  }> {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/stream/${animeId}/availability?ep=${episodeNumber}`);
      if (!res.ok) throw new Error('Availability check failed');
      return await res.json();
    } catch {
      return {
        animeId,
        anilistId: parseInt(animeId, 10) || 16498,
        episode: episodeNumber,
        availableAudios: ['sub', 'dub'],
        languageStatus: {
          sub: 'available',
          dub: 'available',
          hindi: 'unavailable',
        },
        hasHindi: false,
        hasDub: true,
        hasSub: true,
      };
    }
  },

  async reportStreamFailure(serverId: string): Promise<void> {
    try {
      await fetch(`${API_BASE}/stream/report-failure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverId }),
      });
    } catch {}
  },

  async getStream(
    animeId: string,
    episodeNumber: number,
    audio: 'sub' | 'dub' | 'hindi' = 'sub',
    server?: string,
    time?: number,
    forceRefresh = false,
    options?: {
      autoplay?: boolean;
      autoNext?: boolean;
      autoSkipIntro?: boolean;
    }
  ) {
    try {
      const query = new URLSearchParams({ audio });
      if (server) query.set('server', server);
      if (time && time > 0) query.set('time', Math.floor(time).toString());
      if (options?.autoplay === false) query.set('autoplay', 'false');
      if (options?.autoNext === false) query.set('autonext', 'false');
      if (options?.autoSkipIntro === false) query.set('autoSkipIntro', 'false');

      return await cachedFetchJson<any>(
        `${API_BASE}/stream/${animeId}/${episodeNumber}?${query.toString()}`,
        45,
        forceRefresh
      );
    } catch (err: any) {
      const isHindi = audio === 'hindi';
      const anilistId = parseInt(animeId, 10) || 16498;

      if (isHindi) {
        return {
          stream: {
            available: false,
            embedUrl: '',
            provider: 'DevilMotion Hindi Stream',
            audio,
            availableAudios: ['sub', 'dub'],
            currentServer: '',
            servers: [],
            message: 'Hindi Dub is currently unavailable for this episode.',
            iframeOptions: {
              allow: 'fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
              referrerPolicy: 'strict-origin-when-cross-origin',
            },
            metadata: {
              anilistId,
              malId: null,
              episodeNumber,
            },
          },
          servers: [],
          iframeOptions: {
            allow: 'fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
            referrerPolicy: 'strict-origin-when-cross-origin',
          },
        };
      }

      // Safe fallback prioritizing AniEmbed (Stream 1) and AnimeEmbed (Stream 2)
      const aniEmbedUrl = `https://aniembed.se/e/${anilistId}/${episodeNumber}?lang=${audio}&autoplay=0`;
      const animeEmbedUrl = `https://animeembed.com/embed/ani/${anilistId}/${episodeNumber}?track=${audio}&autoPlay=0&autoSkip=1`;

      const safeServers = [
        { id: 'aniembed-ultra', name: 'Stream 1 (Ultra)', whiteLabelName: 'Stream 1 (Ultra)', priority: 10, isDefault: true },
        { id: 'animeembed-direct', name: 'Stream 2 (Rapid)', whiteLabelName: 'Stream 2 (Rapid)', priority: 8 },
      ];

      return {
        stream: {
          available: true,
          embedUrl: aniEmbedUrl,
          provider: 'Stream 1 (Ultra)',
          audio,
          availableAudios: ['sub', 'dub'],
          currentServer: 'aniembed-ultra',
          servers: safeServers,
          iframeOptions: {
            allow: 'fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
            referrerPolicy: 'strict-origin-when-cross-origin',
          },
          metadata: {
            anilistId,
            malId: null,
            episodeNumber,
          },
        },
        servers: safeServers,
        iframeOptions: {
          allow: 'fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
          referrerPolicy: 'strict-origin-when-cross-origin',
        },
      };
    }
  },

  // --- USER WATCHLIST & HISTORY (Stored in localStorage client-side) ---
  async getUserWatchlist(): Promise<AnimeItem[]> {
    return [];
  },

  async addToUserWatchlist(_animeId: string) {
    // Client-side state managed in WatchlistContext / localStorage
  },

  async removeFromUserWatchlist(_animeId: string) {
    // Client-side state managed in WatchlistContext / localStorage
  },

  async getUserHistory() {
    return [];
  },

  async saveUserHistory(_params: {
    animeId: string;
    episodeNumber: number;
    progressSeconds: number;
    durationSeconds: number;
    completed: boolean;
  }) {
    // Client-side playback history managed in localStorage
  },

  // --- AUTHENTICATION & USER MANAGEMENT (Public Platform - No accounts/login required) ---
  async login(_email: string, _password: string): Promise<{ user: any; token: string }> {
    return { user: null, token: '' };
  },

  async register(_name: string, _email: string, _password: string): Promise<{ user: any; token: string }> {
    return { user: null, token: '' };
  },

  async getCurrentUser(): Promise<any | null> {
    return null;
  },

  logoutUser() {
    localStorage.removeItem('devilmotion_token');
  },

  // --- ADMIN DASHBOARD ---
  async getAdminStats() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/stats`, { headers });
    if (!res.ok) throw new Error('Unauthorized or failed to load stats');
    return await res.json();
  },

  async triggerAniListSync() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/sync/anilist`, {
      method: 'POST',
      headers,
    });
    return await res.json();
  },

  async triggerAnikotoSync() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/sync/anikoto`, {
      method: 'POST',
      headers,
    });
    return await res.json();
  },

  async triggerJikanSync() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/sync/jikan`, {
      method: 'POST',
      headers,
    });
    return await res.json();
  },

  async triggerScheduleSync() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/sync/schedule`, {
      method: 'POST',
      headers,
    });
    return await res.json();
  },

  async getAdminSyncLogs() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/sync-logs`, { headers });
    return await res.json();
  },

  async getAdminMappings() {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/mappings`, { headers });
    return await res.json();
  },

  async toggleProvider(providerId: string, enabled: boolean) {
    const headers = await getAdminAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE}/admin/providers/${providerId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled }),
    });
    return await res.json();
  },

  // --- High-Speed Prefetching & Summary Store for Zero-Latency UI ---
  getCachedAnimeSummary(id?: string): AnimeItem | null {
    if (!id) return null;
    return animeSummaryCache.get(String(id)) || null;
  },

  primeAnimeSummary(anime?: AnimeItem | null): void {
    if (anime) primeAnimeItem(anime);
  },

  preloadRouteChunk(routeKey: 'details' | 'watch' | 'filter' | 'movies' | 'schedule' | 'genres'): void {
    if (routeChunkPrefetched.has(routeKey)) return;
    routeChunkPrefetched.add(routeKey);
    if (routeKey === 'details') import('../pages/AnimeDetailsPage').catch(() => {});
    else if (routeKey === 'watch') import('../pages/WatchPage').catch(() => {});
    else if (routeKey === 'filter') import('../pages/AnimeCatalogPage').catch(() => {});
    else if (routeKey === 'movies') import('../pages/MoviesPage').catch(() => {});
    else if (routeKey === 'schedule') import('../pages/SchedulePage').catch(() => {});
    else if (routeKey === 'genres') import('../pages/GenresPage').catch(() => {});
  },

  prefetchAnimeDetails(id: string | number): void {
    if (!id) return;
    this.preloadRouteChunk('details');
    this.getAnimeDetails(String(id)).catch(() => {});
  },

  prefetchStream(animeId: string | number, episodeNumber = 1, audio: 'sub' | 'dub' | 'hindi' = 'sub'): void {
    if (!animeId) return;
    this.preloadRouteChunk('watch');
    this.getStream(String(animeId), episodeNumber, audio).catch(() => {});
  },
};
