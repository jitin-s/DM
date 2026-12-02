import axios from 'axios';
import { prisma } from '../db';
import { AniListService } from './anilistService';
import { JikanService } from './jikanService';

const TVMAZE_API_BASE = 'https://api.tvmaze.com';
const JIKAN_BASE_URL = process.env.JIKAN_BASE_URL || 'https://api.jikan.moe/v4';

export interface NormalizedVoiceActor {
  id: string;
  anilistId: number | null;
  malId?: number | null;
  name: string;
  nativeName?: string | null;
  language: string;
  image: string | null;
  roleNotes?: string | null;
  dubGroup?: string | null;
}

export interface NormalizedCharacterCast {
  id: string;
  anilistId: number | null;
  malId?: number | null;
  name: string;
  nativeName?: string | null;
  alternativeNames: string[];
  role: 'Main' | 'Supporting' | 'Background';
  image: string | null;
  description: string | null;
  gender?: string | null;
  age?: string | null;
  favourites?: number;
  voiceActor: NormalizedVoiceActor;
  voiceActors: NormalizedVoiceActor[];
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
  voiceActors: Array<NormalizedVoiceActor & { animeTitle?: string; animeId?: string }>;
  animeAppearances: Array<{
    id: string;
    anilistId: number | null;
    malId: number | null;
    title: string;
    coverImage: string | null;
    format: string | null;
    year: number | null;
    characterRole: string;
    voiceActors: NormalizedVoiceActor[];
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

function formatCharacterRole(role?: string | null): 'Main' | 'Supporting' | 'Background' {
  const upper = String(role || 'SUPPORTING').toUpperCase();
  if (upper === 'MAIN') return 'Main';
  if (upper === 'BACKGROUND') return 'Background';
  return 'Supporting';
}

function cleanText(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/~!([\s\S]*?)!~/g, '[Spoiler: $1]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned || null;
}

function formatFuzzyDate(d?: { year?: number | null; month?: number | null; day?: number | null } | null): string | null {
  if (!d || (!d.year && !d.month && !d.day)) return null;
  const parts: string[] = [];
  if (d.month) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    parts.push(months[Math.max(0, Math.min(11, d.month - 1))]);
  }
  if (d.day) parts.push(String(d.day));
  if (d.year) parts.push(String(d.year));
  return parts.join(' ') || null;
}

function normalizeToken(val?: string | null): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesLikelyMatch(a?: string | null, b?: string | null): boolean {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const ta = na.split(' ').filter(t => t.length > 1);
  const tb = nb.split(' ').filter(t => t.length > 1);
  if (ta.length === 0 || tb.length === 0) return false;

  // Handle Last-First vs First-Last swaps (e.g. "Monkey D. Luffy" vs "Luffy Monkey")
  const overlap = ta.filter(t => tb.includes(t));
  if (overlap.length >= Math.min(ta.length, tb.length) && overlap.length >= 1) {
    if (ta.length === 1 || tb.length === 1) {
      return na.includes(nb) || nb.includes(na);
    }
    return overlap.length >= 2 || (ta.length === 1 && tb.length === 1);
  }
  return false;
}

function mapCountryToLanguage(country?: { name?: string | null; code?: string | null } | null): string {
  const code = String(country?.code || '').toUpperCase();
  const name = String(country?.name || '').toLowerCase();
  if (code === 'JP' || name.includes('japan')) return 'Japanese';
  if (code === 'US' || code === 'GB' || code === 'CA' || code === 'AU' || name.includes('united states') || name.includes('united kingdom')) {
    return 'English';
  }
  if (code === 'KR' || name.includes('korea')) return 'Korean';
  if (code === 'CN' || code === 'TW' || name.includes('china') || name.includes('taiwan')) return 'Chinese';
  if (code === 'FR' || name.includes('france')) return 'French';
  if (code === 'DE' || name.includes('germany')) return 'German';
  if (code === 'ES' || code === 'MX' || name.includes('spain') || name.includes('mexico')) return 'Spanish';
  if (code === 'IT' || name.includes('italy')) return 'Italian';
  if (code === 'BR' || code === 'PT' || name.includes('brazil') || name.includes('portugal')) return 'Portuguese';
  return 'Voice Cast';
}

function sortVoiceActors(vas: NormalizedVoiceActor[]): NormalizedVoiceActor[] {
  const rank = (lang: string) => {
    const l = lang.toLowerCase();
    if (l === 'japanese') return 0;
    if (l === 'english') return 1;
    if (l === 'korean') return 2;
    if (l === 'chinese') return 3;
    return 4;
  };
  return [...vas].sort((a, b) => {
    const r = rank(a.language) - rank(b.language);
    if (r !== 0) return r;
    return a.language.localeCompare(b.language);
  });
}

function parseAniListCharacterRelationships(descriptionRaw?: string | null): Array<{ characterId: string; name: string; relationNote: string }> {
  if (!descriptionRaw) return [];
  const results: Array<{ characterId: string; name: string; relationNote: string }> = [];
  const seen = new Set<string>();
  const linkRegex = /\[([^\]]+)\]\(https?:\/\/anilist\.co\/character\/(\d+)[^)]*\)(?:\s*\(([^)]+)\))?/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(descriptionRaw)) !== null) {
    const name = match[1].trim();
    const charId = match[2].trim();
    const paren = match[3] ? match[3].trim() : '';
    if (!seen.has(charId)) {
      seen.add(charId);
      results.push({
        characterId: charId,
        name,
        relationNote: paren || 'Referenced Character',
      });
    }
  }
  return results.slice(0, 12);
}

export class CastService {
  private static cache = new Map<string, { data: any; expiry: number }>();
  private static inFlight = new Map<string, Promise<any>>();
  private static readonly CAST_TTL_MS = 1000 * 60 * 30; // 30 minutes
  private static readonly PROFILE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

  private static async withCache<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = this.cache.get(key);
    if (cached && cached.expiry > Date.now()) {
      return cached.data as T;
    }
    if (this.inFlight.has(key)) {
      return this.inFlight.get(key) as Promise<T>;
    }
    const p = (async () => {
      try {
        const res = await loader();
        this.cache.set(key, { data: res, expiry: Date.now() + ttlMs });
        return res;
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, p);
    return p;
  }

  /**
   * Resolve numeric AniList ID (and optional MAL ID / metadata) from any DevilMotion anime identifier
   */
  private static async resolveAnimeIdentity(rawIdentifier: string): Promise<{
    anilistId: number | null;
    malId: number | null;
    dbAnimeId: string | null;
    titleEnglish: string;
    titleRomaji: string;
    year: number | null;
    format: string;
    totalEpisodes: number | null;
  } | null> {
    const cleanId = String(rawIdentifier || '').replace(/^(mal|anilist)-/i, '').trim();
    if (!cleanId) return null;

    const isExplicitMal = String(rawIdentifier).toLowerCase().startsWith('mal-');
    const numericId = parseInt(cleanId, 10);
    const isNumeric = !isNaN(numericId) && String(numericId) === cleanId;

    return this.withCache(`identity:${rawIdentifier}`, this.PROFILE_TTL_MS, async () => {
      try {
        let dbRecord: any = null;
        if (isNumeric) {
          dbRecord = await prisma.anime.findFirst({
            where: isExplicitMal
              ? { malId: numericId }
              : { OR: [{ anilistId: numericId }, { malId: numericId }] },
            select: {
              id: true,
              anilistId: true,
              malId: true,
              titleEnglish: true,
              titleRomaji: true,
              releaseYear: true,
              format: true,
              totalEpisodes: true,
            },
          });
        } else {
          dbRecord = await prisma.anime.findUnique({
            where: { id: cleanId },
            select: {
              id: true,
              anilistId: true,
              malId: true,
              titleEnglish: true,
              titleRomaji: true,
              releaseYear: true,
              format: true,
              totalEpisodes: true,
            },
          });
        }

        if (dbRecord?.anilistId) {
          return {
            anilistId: dbRecord.anilistId,
            malId: dbRecord.malId || null,
            dbAnimeId: dbRecord.id,
            titleEnglish: dbRecord.titleEnglish,
            titleRomaji: dbRecord.titleRomaji,
            year: dbRecord.releaseYear || null,
            format: dbRecord.format || 'TV',
            totalEpisodes: dbRecord.totalEpisodes || null,
          };
        }
      } catch {
        // Proceed without DB if unavailable
      }

      if (isNumeric) {
        if (!isExplicitMal) {
          return {
            anilistId: numericId,
            malId: null,
            dbAnimeId: null,
            titleEnglish: '',
            titleRomaji: '',
            year: null,
            format: 'TV',
            totalEpisodes: null,
          };
        }
        const byMal = await AniListService.getDetailsByMalId(numericId);
        if (byMal?.id) {
          return {
            anilistId: byMal.id,
            malId: byMal.idMal || numericId,
            dbAnimeId: null,
            titleEnglish: byMal.title?.english || byMal.title?.romaji || '',
            titleRomaji: byMal.title?.romaji || '',
            year: byMal.seasonYear || byMal.startDate?.year || null,
            format: byMal.format || 'TV',
            totalEpisodes: byMal.episodes || null,
          };
        }
      }

      const cleanTitle = cleanId.replace(/-/g, ' ').trim();
      if (cleanTitle) {
        try {
          const searchRes = await AniListService.search({ query: cleanTitle, perPage: 1 });
          const first = searchRes.items?.[0];
          if (first?.id) {
            return {
              anilistId: first.id,
              malId: first.idMal || null,
              dbAnimeId: null,
              titleEnglish: first.title?.english || first.title?.romaji || '',
              titleRomaji: first.title?.romaji || '',
              year: first.seasonYear || first.startDate?.year || null,
              format: first.format || 'TV',
              totalEpisodes: first.episodes || null,
            };
          }
        } catch {}
      }

      return null;
    });
  }

  /**
   * Fetch paginated Anime Characters & Multi-Language Voice Actors directly from AniList (with Jikan fallback)
   */
  static async getAnimeCast(
    identifier: string,
    page = 1,
    perPage = 24
  ): Promise<{
    animeId: string;
    anilistId: number | null;
    characters: NormalizedCharacterCast[];
    pageInfo: {
      total: number;
      currentPage: number;
      lastPage: number;
      hasNextPage: boolean;
      perPage: number;
    };
    availableLanguages: string[];
  }> {
    const identity = await this.resolveAnimeIdentity(identifier);
    if (!identity || !identity.anilistId) {
      return {
        animeId: identifier,
        anilistId: null,
        characters: [],
        pageInfo: { total: 0, currentPage: page, lastPage: 1, hasNextPage: false, perPage },
        availableLanguages: [],
      };
    }

    const anilistId = identity.anilistId;
    const cacheKey = `cast:${anilistId}:p${page}:n${perPage}`;

    return this.withCache(cacheKey, this.CAST_TTL_MS, async () => {
      const gql = `
        query ($id: Int, $page: Int, $perPage: Int) {
          Media(id: $id, type: ANIME) {
            id
            idMal
            characters(page: $page, perPage: $perPage, sort: [ROLE, FAVOURITES_DESC, ID]) {
              pageInfo {
                total
                currentPage
                lastPage
                hasNextPage
                perPage
              }
              edges {
                role
                node {
                  id
                  name {
                    full
                    native
                    alternative
                  }
                  image {
                    large
                    medium
                  }
                  description(asHtml: false)
                  gender
                  age
                  favourites
                }
                voiceActorRoles(sort: [LANGUAGE, RELEVANCE]) {
                  roleNotes
                  dubGroup
                  voiceActor {
                    id
                    name {
                      full
                      native
                    }
                    languageV2
                    image {
                      large
                      medium
                    }
                    primaryOccupations
                  }
                }
              }
            }
          }
        }
      `;

      let edges: any[] = [];
      let pageInfo = { total: 0, currentPage: page, lastPage: 1, hasNextPage: false, perPage };
      let malId = identity.malId;

      try {
        const data = await AniListService.query(gql, { id: anilistId, page, perPage });
        const media = data?.Media;
        if (media?.idMal && !malId) malId = media.idMal;
        edges = media?.characters?.edges || [];
        if (media?.characters?.pageInfo) {
          pageInfo = {
            total: media.characters.pageInfo.total || edges.length,
            currentPage: media.characters.pageInfo.currentPage || page,
            lastPage: media.characters.pageInfo.lastPage || 1,
            hasNextPage: Boolean(media.characters.pageInfo.hasNextPage),
            perPage: media.characters.pageInfo.perPage || perPage,
          };
        }
      } catch (err: any) {
        console.warn(`[CastService] AniList cast query failed for ${anilistId}:`, err.message);
      }

      const languageSet = new Set<string>();
      const normalized: NormalizedCharacterCast[] = [];

      for (const edge of edges) {
        const node = edge?.node;
        if (!node?.name?.full) continue;

        const seenVa = new Set<string>();
        const vas: NormalizedVoiceActor[] = [];

        for (const roleItem of edge.voiceActorRoles || []) {
          const va = roleItem?.voiceActor;
          if (!va?.name?.full) continue;
          const lang = va.languageV2 || 'Japanese';
          const dedupeKey = `${va.id}:${lang}`;
          if (seenVa.has(dedupeKey)) continue;
          seenVa.add(dedupeKey);
          languageSet.add(lang);

          vas.push({
            id: String(va.id),
            anilistId: va.id,
            name: va.name.full.trim(),
            nativeName: va.name.native || null,
            language: lang,
            image: va.image?.large || va.image?.medium || null,
            roleNotes: roleItem.roleNotes || null,
            dubGroup: roleItem.dubGroup || null,
          });
        }

        const sortedVas = sortVoiceActors(vas);
        const primaryVa: NormalizedVoiceActor =
          sortedVas.find(v => v.language === 'Japanese') ||
          sortedVas[0] || {
            id: '',
            anilistId: null,
            name: '',
            language: 'Japanese',
            image: null,
          };

        normalized.push({
          id: String(node.id),
          anilistId: node.id,
          name: node.name.full.trim(),
          nativeName: node.name.native || null,
          alternativeNames: Array.isArray(node.name.alternative)
            ? node.name.alternative.filter(Boolean)
            : [],
          role: formatCharacterRole(edge.role),
          image: node.image?.large || node.image?.medium || null,
          description: cleanText(node.description),
          gender: node.gender || null,
          age: node.age || null,
          favourites: typeof node.favourites === 'number' ? node.favourites : 0,
          voiceActor: primaryVa,
          voiceActors: sortedVas,
        });
      }

      // Honest fallback to Jikan only if AniList returned empty on page 1 and malId exists
      if (normalized.length === 0 && page === 1 && malId) {
        try {
          const jikanChars = await JikanService.getAnimeCharacters(malId);
          for (const item of jikanChars.slice(0, perPage)) {
            const c = item.character;
            if (!c?.name) continue;
            const vas: NormalizedVoiceActor[] = [];
            for (const vaEntry of item.voice_actors || []) {
              const p = vaEntry.person;
              if (!p?.name) continue;
              const lang = vaEntry.language || 'Japanese';
              languageSet.add(lang);
              vas.push({
                id: p.mal_id ? `mal:${p.mal_id}` : '',
                anilistId: null,
                malId: p.mal_id || null,
                name: p.name,
                language: lang,
                image: p.images?.jpg?.image_url || null,
              });
            }
            const sortedVas = sortVoiceActors(vas);
            const primaryVa: NormalizedVoiceActor =
              sortedVas.find(v => v.language === 'Japanese') ||
              sortedVas[0] || {
                id: '',
                anilistId: null,
                name: '',
                language: 'Japanese',
                image: null,
              };
            normalized.push({
              id: c.mal_id ? `mal:${c.mal_id}` : c.name,
              anilistId: null,
              malId: c.mal_id || null,
              name: c.name,
              alternativeNames: [],
              role: formatCharacterRole(item.role),
              image: c.images?.jpg?.image_url || c.images?.webp?.image_url || null,
              description: null,
              voiceActor: primaryVa,
              voiceActors: sortedVas,
            });
          }
          pageInfo = {
            total: jikanChars.length,
            currentPage: 1,
            lastPage: 1,
            hasNextPage: false,
            perPage,
          };
        } catch {}
      }

      return {
        animeId: String(anilistId),
        anilistId,
        characters: normalized,
        pageInfo,
        availableLanguages: Array.from(languageSet).sort((a, b) => {
          if (a === 'Japanese') return -1;
          if (b === 'Japanese') return 1;
          if (a === 'English') return -1;
          if (b === 'English') return 1;
          return a.localeCompare(b);
        }),
      };
    });
  }

  /**
   * Fetch verified episode-specific voice cast & episode details (never fabricates or fakes general cast as episode cast)
   */
  static async getEpisodeCast(
    identifier: string,
    episodeNumber: number
  ): Promise<{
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
  }> {
    const safeEp = Math.max(1, episodeNumber || 1);
    const cacheKey = `epcast:${identifier}:ep${safeEp}`;

    return this.withCache(cacheKey, this.CAST_TTL_MS, async () => {
      const identity = await this.resolveAnimeIdentity(identifier);
      let titleEng = identity?.titleEnglish || '';
      let titleRom = identity?.titleRomaji || '';
      let releaseYear = identity?.year || null;
      let startMonth: number | null = null;
      let dbEpInfo: any = null;

      // Ensure we have full title/startDate info if identity came only from numeric ID
      if (identity?.anilistId && (!titleEng || !releaseYear)) {
        try {
          const media = await AniListService.getDetails(identity.anilistId);
          if (media) {
            titleEng = media.title?.english || media.title?.romaji || titleEng;
            titleRom = media.title?.romaji || titleRom;
            releaseYear = media.seasonYear || media.startDate?.year || releaseYear;
            startMonth = media.startDate?.month || null;
          }
        } catch {}
      }

      // Check local DB episode record if present for title / airDate matching
      if (identity?.dbAnimeId) {
        try {
          dbEpInfo = await prisma.episode.findUnique({
            where: {
              animeId_episodeNumber: {
                animeId: identity.dbAnimeId,
                episodeNumber: safeEp,
              },
            },
          });
        } catch {}
      }

      const emptyEpisodeInfo = {
        number: safeEp,
        title: dbEpInfo?.episodeTitle && !/^episode\s+\d+$/i.test(dbEpInfo.episodeTitle) ? dbEpInfo.episodeTitle : null,
        japaneseTitle: dbEpInfo?.japaneseTitle || null,
        airDate: dbEpInfo?.airedAt ? new Date(dbEpInfo.airedAt).toISOString().split('T')[0] : dbEpInfo?.releaseDate || null,
        synopsis: null as string | null,
        runtime: null as number | null,
      };

      if (!titleEng && !titleRom) {
        return {
          animeId: identifier,
          episodeNumber: safeEp,
          episodeCastAvailable: false,
          source: null,
          episodeInfo: emptyEpisodeInfo,
          episodeCast: [],
        };
      }

      // Fetch general AniList characters concurrently so we can cross-link IDs/images/descriptions accurately
      const castPromise = this.getAnimeCast(identifier, 1, 30).catch(() => ({ characters: [] as NormalizedCharacterCast[] }));

      // Match Japanese Anime on TVmaze cleanly (strictly Animation + Japan/Anime + title & season alignment)
      let matchedShow: any = null;
      let matchedEp: any = null;
      let rawGuestCast: any[] = [];

      try {
        const searchQueries = Array.from(new Set([titleEng, titleRom].filter(Boolean)));
        for (const q of searchQueries) {
          const sRes = await axios.get(`${TVMAZE_API_BASE}/search/shows`, {
            params: { q },
            timeout: 3200,
          });
          const candidates = Array.isArray(sRes.data) ? sRes.data : [];
          const animMatch = candidates.find((entry: any) => {
            const s = entry?.show;
            if (!s || s.type !== 'Animation') return false;
            const isJapaneseOrigin =
              s.language === 'Japanese' ||
              s.network?.country?.code === 'JP' ||
              s.webChannel?.country?.code === 'JP' ||
              (Array.isArray(s.genres) && s.genres.includes('Anime'));
            if (!isJapaneseOrigin) return false;
            const normShow = normalizeToken(s.name);
            const normQ = normalizeToken(q);
            return normShow === normQ || normShow.includes(normQ) || normQ.includes(normShow);
          });
          if (animMatch?.show) {
            matchedShow = animMatch.show;
            break;
          }
        }

        if (matchedShow?.id) {
          const epsRes = await axios.get(`${TVMAZE_API_BASE}/shows/${matchedShow.id}/episodes`, {
            timeout: 3200,
          });
          const tvEpisodes: any[] = Array.isArray(epsRes.data) ? epsRes.data : [];

          if (tvEpisodes.length > 0) {
            const showPremieredYear = matchedShow.premiered ? parseInt(String(matchedShow.premiered).slice(0, 4), 10) : null;

            // 1. Match by verified known episode title if DB has a real title
            if (emptyEpisodeInfo.title) {
              const targetTitle = normalizeToken(emptyEpisodeInfo.title);
              matchedEp = tvEpisodes.find(ep => {
                const nt = normalizeToken(ep.name);
                return nt && targetTitle && (nt === targetTitle || nt.includes(targetTitle) || targetTitle.includes(nt));
              });
            }

            // 2. Match Season 1 / continuous series when premiere year aligns
            if (!matchedEp && releaseYear && showPremieredYear && Math.abs(releaseYear - showPremieredYear) <= 1) {
              const s1Eps = tvEpisodes.filter(ep => ep.season === 1 && typeof ep.number === 'number');
              matchedEp = s1Eps.find(ep => ep.number === safeEp) || tvEpisodes[safeEp - 1];
            }

            // 3. Match Sequel Season by season premiere year (+ optional month) when AniList splits seasons
            if (!matchedEp && releaseYear && tvEpisodes.some(ep => ep.season > 1)) {
              const seasonsMap = new Map<number, any[]>();
              for (const ep of tvEpisodes) {
                if (typeof ep.season !== 'number') continue;
                if (!seasonsMap.has(ep.season)) seasonsMap.set(ep.season, []);
                seasonsMap.get(ep.season)!.push(ep);
              }
              for (const [, eps] of seasonsMap.entries()) {
                const firstWithDate = eps.find(e => e.airdate);
                if (!firstWithDate) continue;
                const epYear = parseInt(String(firstWithDate.airdate).slice(0, 4), 10);
                const epMonth = parseInt(String(firstWithDate.airdate).slice(5, 7), 10);
                const yearMatch = epYear === releaseYear;
                const monthMatch = !startMonth || Math.abs(epMonth - startMonth) <= 2;
                if (yearMatch && monthMatch) {
                  matchedEp = eps.find(e => e.number === safeEp) || eps[safeEp - 1];
                  if (matchedEp) break;
                }
              }
            }

            if (matchedEp?.id) {
              const gcRes = await axios.get(`${TVMAZE_API_BASE}/episodes/${matchedEp.id}/guestcast`, {
                timeout: 3200,
              });
              if (Array.isArray(gcRes.data)) {
                rawGuestCast = gcRes.data.filter(
                  (g: any) => g?.voice !== false && g?.character?.name && g?.person?.name
                );
              }
            }
          }
        }
      } catch (err: any) {
        console.warn(`[CastService] Episode cast lookup notice for ${identifier} ep ${safeEp}:`, err.message);
      }

      const animeCast = await castPromise;
      const charactersPool = animeCast.characters || [];

      const seenPair = new Set<string>();
      const episodeCast: EpisodeCastMember[] = [];

      for (const entry of rawGuestCast) {
        const charNameRaw = String(entry.character.name).trim();
        const personNameRaw = String(entry.person.name).trim();
        const dedupeKey = `${normalizeToken(charNameRaw)}:${normalizeToken(personNameRaw)}`;
        if (seenPair.has(dedupeKey)) continue;
        seenPair.add(dedupeKey);

        // Cross-reference AniList anime characters for rich image, description, and ID linking
        const matchedChar = charactersPool.find(
          c => namesLikelyMatch(c.name, charNameRaw) || c.alternativeNames.some(alt => namesLikelyMatch(alt, charNameRaw))
        );

        let matchedVa: NormalizedVoiceActor | undefined;
        if (matchedChar) {
          matchedVa = matchedChar.voiceActors.find(v => namesLikelyMatch(v.name, personNameRaw));
        }
        if (!matchedVa) {
          for (const c of charactersPool) {
            const candidateVa = c.voiceActors.find(v => namesLikelyMatch(v.name, personNameRaw));
            if (candidateVa) {
              matchedVa = candidateVa;
              break;
            }
          }
        }

        const language =
          matchedVa?.language ||
          mapCountryToLanguage(entry.person?.country);

        const roleLabel = matchedChar
          ? `${matchedChar.role} • Episode ${safeEp}`
          : `Featured • Episode ${safeEp}`;

        episodeCast.push({
          id: matchedChar?.id || `tvm-${entry.character.id || dedupeKey}`,
          characterId: matchedChar?.id || null,
          characterName: charNameRaw,
          characterImage:
            entry.character?.image?.medium ||
            entry.character?.image?.original ||
            matchedChar?.image ||
            null,
          characterDescription: matchedChar?.description || null,
          role: roleLabel,
          voiceActorId: matchedVa?.id || null,
          voiceActorName: personNameRaw,
          voiceActorImage:
            entry.person?.image?.medium ||
            entry.person?.image?.original ||
            matchedVa?.image ||
            null,
          voiceLanguage: language,
        });
      }

      const episodeInfo = {
        number: safeEp,
        title: emptyEpisodeInfo.title || matchedEp?.name || null,
        japaneseTitle: emptyEpisodeInfo.japaneseTitle,
        airDate: emptyEpisodeInfo.airDate || matchedEp?.airdate || null,
        synopsis: cleanText(matchedEp?.summary) || null,
        runtime: typeof matchedEp?.runtime === 'number' ? matchedEp.runtime : null,
      };

      return {
        animeId: String(identity?.anilistId || identifier),
        episodeNumber: safeEp,
        episodeCastAvailable: episodeCast.length > 0,
        source: episodeCast.length > 0 ? 'TVmaze Episode Credits + AniList' : null,
        episodeInfo,
        episodeCast,
      };
    });
  }

  /**
   * Fetch rich Character Details (AniList Character primary, Jikan fallback for `mal:` IDs)
   */
  static async getCharacterDetails(rawCharacterId: string): Promise<CharacterDetailsProfile | null> {
    const clean = String(rawCharacterId || '').trim();
    if (!clean) return null;

    return this.withCache(`character:${clean}`, this.PROFILE_TTL_MS, async () => {
      if (clean.startsWith('mal:')) {
        const malCharId = parseInt(clean.replace('mal:', ''), 10);
        if (!isNaN(malCharId)) {
          try {
            const res = await axios.get(`${JIKAN_BASE_URL}/characters/${malCharId}/full`, { timeout: 5000 });
            const d = res.data?.data;
            if (!d) return null;

            const vas = (d.voices || []).map((v: any) => ({
              id: v.person?.mal_id ? `mal:${v.person.mal_id}` : '',
              anilistId: null,
              malId: v.person?.mal_id || null,
              name: v.person?.name || '',
              language: v.language || 'Japanese',
              image: v.person?.images?.jpg?.image_url || null,
            })).filter((v: any) => v.name);

            const animeAppearances = (d.anime || []).slice(0, 16).map((a: any) => ({
              id: `mal-${a.anime?.mal_id}`,
              anilistId: null,
              malId: a.anime?.mal_id || null,
              title: a.anime?.title || 'Anime',
              coverImage: a.anime?.images?.jpg?.large_image_url || a.anime?.images?.jpg?.image_url || null,
              format: 'TV',
              year: null,
              characterRole: formatCharacterRole(a.role),
              voiceActors: [],
            }));

            return {
              id: clean,
              source: 'JIKAN',
              name: d.name,
              nativeName: d.name_kanji || null,
              alternativeNames: Array.isArray(d.nicknames) ? d.nicknames : [],
              spoilerNames: [],
              image: d.images?.jpg?.image_url || d.images?.webp?.image_url || null,
              description: cleanText(d.about),
              gender: null,
              age: null,
              dateOfBirth: null,
              bloodType: null,
              favourites: typeof d.favorites === 'number' ? d.favorites : null,
              voiceActors: vas,
              animeAppearances,
              relationships: [],
            };
          } catch {
            return null;
          }
        }
        return null;
      }

      const anilistCharId = parseInt(clean, 10);
      if (isNaN(anilistCharId)) return null;

      const gql = `
        query ($id: Int) {
          Character(id: $id) {
            id
            name {
              full
              native
              alternative
              alternativeSpoiler
            }
            image {
              large
              medium
            }
            description(asHtml: false)
            gender
            age
            dateOfBirth {
              year
              month
              day
            }
            bloodType
            favourites
            media(page: 1, perPage: 16, type: ANIME, sort: [POPULARITY_DESC]) {
              edges {
                characterRole
                voiceActorRoles(sort: [LANGUAGE, RELEVANCE]) {
                  roleNotes
                  dubGroup
                  voiceActor {
                    id
                    name {
                      full
                      native
                    }
                    languageV2
                    image {
                      large
                      medium
                    }
                  }
                }
                node {
                  id
                  idMal
                  title {
                    english
                    romaji
                  }
                  format
                  seasonYear
                  coverImage {
                    large
                    medium
                  }
                }
              }
            }
          }
        }
      `;

      const data = await AniListService.query(gql, { id: anilistCharId });
      const ch = data?.Character;
      if (!ch) return null;

      const vaMap = new Map<string, NormalizedVoiceActor & { animeTitle?: string; animeId?: string }>();
      const animeAppearances: CharacterDetailsProfile['animeAppearances'] = [];

      for (const edge of ch.media?.edges || []) {
        const m = edge.node;
        if (!m?.id) continue;
        const animeTitle = m.title?.english || m.title?.romaji || 'Anime';

        const appearanceVas: NormalizedVoiceActor[] = [];
        for (const roleItem of edge.voiceActorRoles || []) {
          const va = roleItem?.voiceActor;
          if (!va?.name?.full) continue;
          const lang = va.languageV2 || 'Japanese';
          const normalizedVa: NormalizedVoiceActor = {
            id: String(va.id),
            anilistId: va.id,
            name: va.name.full.trim(),
            nativeName: va.name.native || null,
            language: lang,
            image: va.image?.large || va.image?.medium || null,
            roleNotes: roleItem.roleNotes || null,
            dubGroup: roleItem.dubGroup || null,
          };
          appearanceVas.push(normalizedVa);

          const globalKey = `${va.id}:${lang}`;
          if (!vaMap.has(globalKey)) {
            vaMap.set(globalKey, { ...normalizedVa, animeTitle, animeId: String(m.id) });
          }
        }

        animeAppearances.push({
          id: String(m.id),
          anilistId: m.id,
          malId: m.idMal || null,
          title: animeTitle,
          coverImage: m.coverImage?.large || m.coverImage?.medium || null,
          format: m.format || 'TV',
          year: m.seasonYear || null,
          characterRole: formatCharacterRole(edge.characterRole),
          voiceActors: sortVoiceActors(appearanceVas),
        });
      }

      const sortedVas = sortVoiceActors(Array.from(vaMap.values())) as Array<
        NormalizedVoiceActor & { animeTitle?: string; animeId?: string }
      >;

      return {
        id: String(ch.id),
        source: 'ANILIST',
        name: ch.name?.full || 'Character',
        nativeName: ch.name?.native || null,
        alternativeNames: Array.isArray(ch.name?.alternative) ? ch.name.alternative.filter(Boolean) : [],
        spoilerNames: Array.isArray(ch.name?.alternativeSpoiler) ? ch.name.alternativeSpoiler.filter(Boolean) : [],
        image: ch.image?.large || ch.image?.medium || null,
        description: cleanText(ch.description),
        gender: ch.gender || null,
        age: ch.age || null,
        dateOfBirth: formatFuzzyDate(ch.dateOfBirth),
        bloodType: ch.bloodType || null,
        favourites: typeof ch.favourites === 'number' ? ch.favourites : null,
        voiceActors: sortedVas,
        animeAppearances,
        relationships: parseAniListCharacterRelationships(ch.description),
      };
    });
  }

  /**
   * Fetch rich Voice Actor Details (AniList Staff `characterMedia`, never mixing non-voice staff roles)
   */
  static async getVoiceActorDetails(
    rawStaffId: string,
    contextAnimeId?: string
  ): Promise<VoiceActorDetailsProfile | null> {
    const clean = String(rawStaffId || '').trim();
    if (!clean) return null;

    const baseProfile = await this.withCache(`va:${clean}`, this.PROFILE_TTL_MS, async (): Promise<Omit<VoiceActorDetailsProfile, 'rolesInContextAnime'> | null> => {
      if (clean.startsWith('mal:')) {
        const malPersonId = parseInt(clean.replace('mal:', ''), 10);
        if (!isNaN(malPersonId)) {
          try {
            const res = await axios.get(`${JIKAN_BASE_URL}/people/${malPersonId}/full`, { timeout: 5000 });
            const d = res.data?.data;
            if (!d) return null;

            const roles = (d.voices || []).slice(0, 24).map((v: any) => ({
              characterId: v.character?.mal_id ? `mal:${v.character.mal_id}` : '',
              characterName: v.character?.name || 'Character',
              characterNativeName: null,
              characterImage: v.character?.images?.jpg?.image_url || null,
              role: formatCharacterRole(v.role),
              animeId: v.anime?.mal_id ? `mal-${v.anime.mal_id}` : '',
              animeTitle: v.anime?.title || 'Anime',
              animeCoverImage: v.anime?.images?.jpg?.large_image_url || v.anime?.images?.jpg?.image_url || null,
              animeFormat: 'TV',
              animeYear: null,
            }));

            return {
              id: clean,
              source: 'JIKAN',
              name: d.name || 'Voice Actor',
              nativeName: [d.family_name, d.given_name].filter(Boolean).join(' ') || null,
              alternativeNames: Array.isArray(d.alternate_names) ? d.alternate_names : [],
              language: null,
              image: d.images?.jpg?.image_url || null,
              description: cleanText(d.about),
              primaryOccupations: ['Voice Actor'],
              gender: null,
              homeTown: null,
              dateOfBirth: d.birthday ? String(d.birthday).slice(0, 10) : null,
              yearsActive: [],
              favourites: typeof d.favorites === 'number' ? d.favorites : null,
              animeRoles: roles,
            };
          } catch {
            return null;
          }
        }
        return null;
      }

      const staffId = parseInt(clean, 10);
      if (isNaN(staffId)) return null;

      const gql = `
        query ($id: Int) {
          Staff(id: $id) {
            id
            name {
              full
              native
              alternative
            }
            languageV2
            image {
              large
              medium
            }
            description(asHtml: false)
            primaryOccupations
            gender
            homeTown
            dateOfBirth {
              year
              month
              day
            }
            yearsActive
            favourites
            characterMedia(page: 1, perPage: 25, sort: [POPULARITY_DESC]) {
              edges {
                characterRole
                characters {
                  id
                  name {
                    full
                    native
                  }
                  image {
                    large
                    medium
                  }
                }
                node {
                  id
                  idMal
                  type
                  title {
                    english
                    romaji
                  }
                  format
                  seasonYear
                  coverImage {
                    large
                    medium
                  }
                }
              }
            }
          }
        }
      `;

      const data = await AniListService.query(gql, { id: staffId });
      const st = data?.Staff;
      if (!st) return null;

      const animeRoles: VoiceActorDetailsProfile['animeRoles'] = [];
      const seenRole = new Set<string>();

      for (const edge of st.characterMedia?.edges || []) {
        const media = edge?.node;
        if (!media?.id || media.type !== 'ANIME') continue;
        const chars = edge.characters || [];
        for (const ch of chars) {
          if (!ch?.name?.full) continue;
          const key = `${media.id}:${ch.id}`;
          if (seenRole.has(key)) continue;
          seenRole.add(key);

          animeRoles.push({
            characterId: String(ch.id),
            characterName: ch.name.full.trim(),
            characterNativeName: ch.name.native || null,
            characterImage: ch.image?.large || ch.image?.medium || null,
            role: formatCharacterRole(edge.characterRole),
            animeId: String(media.id),
            animeTitle: media.title?.english || media.title?.romaji || 'Anime',
            animeCoverImage: media.coverImage?.large || media.coverImage?.medium || null,
            animeFormat: media.format || 'TV',
            animeYear: media.seasonYear || null,
          });
        }
      }

      return {
        id: String(st.id),
        source: 'ANILIST',
        name: st.name?.full || 'Voice Actor',
        nativeName: st.name?.native || null,
        alternativeNames: Array.isArray(st.name?.alternative) ? st.name.alternative.filter(Boolean) : [],
        language: st.languageV2 || null,
        image: st.image?.large || st.image?.medium || null,
        description: cleanText(st.description),
        primaryOccupations: Array.isArray(st.primaryOccupations) ? st.primaryOccupations : [],
        gender: st.gender || null,
        homeTown: st.homeTown || null,
        dateOfBirth: formatFuzzyDate(st.dateOfBirth),
        yearsActive: Array.isArray(st.yearsActive) ? st.yearsActive : [],
        favourites: typeof st.favourites === 'number' ? st.favourites : null,
        animeRoles,
      };
    });

    if (!baseProfile) return null;

    let rolesInContextAnime: VoiceActorDetailsProfile['rolesInContextAnime'] = [];
    if (contextAnimeId) {
      const ctxIdentity = await this.resolveAnimeIdentity(contextAnimeId).catch(() => null);
      const targetId = ctxIdentity?.anilistId ? String(ctxIdentity.anilistId) : String(contextAnimeId);
      rolesInContextAnime = baseProfile.animeRoles
        .filter(r => r.animeId === targetId || r.animeId === String(contextAnimeId))
        .map(r => ({
          characterId: r.characterId,
          characterName: r.characterName,
          characterNativeName: r.characterNativeName,
          characterImage: r.characterImage,
          role: r.role,
          animeId: r.animeId,
          animeTitle: r.animeTitle,
        }));
    }

    return {
      ...baseProfile,
      rolesInContextAnime,
    };
  }
}
