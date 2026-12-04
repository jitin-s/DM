/**
 * Verified Official Hindi-Dubbed Anime & Movie Catalog (AniList IDs).
 * Covers official Hindi releases distributed on Crunchyroll India, Netflix India,
 * Muse India, Ani-One India, Studio Ghibli Hindi, and licensed TV/OTT runs.
 * Non-Hindi anime are strictly excluded so the Hindi audio track and embed
 * appear ONLY for anime that actually have official Hindi dubs.
 */

export const OFFICIAL_HINDI_DUBBED_IDS: number[] = [
  151807, // Solo Leveling
  176496, // Solo Leveling Season 2 -Arise from the Shadow-
  113415, // JUJUTSU KAISEN
  145064, // JUJUTSU KAISEN Season 2
  131573, // JUJUTSU KAISEN 0
  101922, // Demon Slayer: Kimetsu no Yaiba
  112151, // Demon Slayer: Mugen Train Movie
  129874, // Demon Slayer: Mugen Train Arc
  142329, // Demon Slayer: Entertainment District Arc
  145139, // Demon Slayer: Swordsmith Village Arc
  166240, // Demon Slayer: Hashira Training Arc
  127230, // Chainsaw Man
  153288, // Kaiju No. 8
  171018, // DAN DA DAN
  185660, // DAN DA DAN Season 2
  154587, // Frieren: Beyond Journey's End
  140960, // SPY x FAMILY
  142838, // SPY x FAMILY Cour 2
  158927, // SPY x FAMILY Season 2
  20,     // Naruto
  1735,   // Naruto: Shippuden
  21,     // ONE PIECE
  16498,  // Attack on Titan
  20958,  // Attack on Titan Season 2
  99147,  // Attack on Titan Season 3
  104578, // Attack on Titan Season 3 Part 2
  110277, // Attack on Titan Final Season
  131681, // Attack on Titan Final Season Part 2
  21459,  // My Hero Academia
  21856,  // My Hero Academia Season 2
  100166, // My Hero Academia Season 3
  117193, // My Hero Academia Season 5
  139630, // My Hero Academia Season 6
  163139, // My Hero Academia Season 7
  97940,  // Black Clover
  137822, // BLUE LOCK
  163146, // BLUE LOCK Season 2
  20605,  // Tokyo Ghoul
  20850,  // Tokyo Ghoul √A
  100240, // Tokyo Ghoul:re
  102351, // Tokyo Ghoul:re 2
  1535,   // Death Note
  21087,  // One-Punch Man
  97668,  // One-Punch Man Season 2
  21355,  // Re:ZERO -Starting Life in Another World-
  108632, // Re:ZERO Season 2
  119661, // Re:ZERO Season 2 Part 2
  163134, // Re:ZERO Season 3
  101280, // That Time I Got Reincarnated as a Slime
  108511, // That Time I Got Reincarnated as a Slime Season 2
  116742, // That Time I Got Reincarnated as a Slime Season 2 Part 2
  156822, // That Time I Got Reincarnated as a Slime Season 3
  108465, // Mushoku Tensei: Jobless Reincarnation
  127720, // Mushoku Tensei Cour 2
  146065, // Mushoku Tensei Season 2
  166873, // Mushoku Tensei Season 2 Part 2
  161645, // The Apothecary Diaries
  176301, // The Apothecary Diaries Season 2
  113717, // Ranking of Kings
  132405, // My Dress-Up Darling
  154768, // My Dress-Up Darling Season 2
  21202,  // KONOSUBA Season 1
  21699,  // KONOSUBA Season 2
  136804, // KONOSUBA Season 3
  151801, // MASHLE: MAGIC AND MUSCLES
  128893, // Hell's Paradise
  151970, // Shangri-La Frontier
  163270, // WIND BREAKER
  115230, // Tower of God
  120120, // Tokyo Revengers
  98659,  // Classroom of the Elite
  145545, // Classroom of the Elite Season 2
  146066, // Classroom of the Elite Season 3
  99263,  // The Rising of the Shield Hero
  111321, // The Rising of the Shield Hero Season 2
  130298, // The Eminence in Shadow
  161964, // The Eminence in Shadow Season 2
  105310, // Fire Force
  114236, // Fire Force Season 2
  106625, // HAIKYU!! TO THE TOP
  113538, // HAIKYU!! TO THE TOP Part 2
  111790, // HAIKYU!! LAND VS. AIR
  153658, // HAIKYU!! The Dumpster Battle
  153518, // Delicious in Dungeon
  177709, // SAKAMOTO DAYS
  170942, // Blue Box
  120377, // Cyberpunk: Edgerunners
  97888,  // BAKI
  124195, // Baki Hanma
  100668, // Arifureta: From Commonplace to World's Strongest
  99423,  // DARLING in the FRANXX
  131518, // Dr. STONE New World
  142770, // Suzume
  21519,  // Your Name.
  199,    // Spirited Away
  164,    // Princess Mononoke
  813,    // Dragon Ball Z
  223,    // Dragon Ball
  21175,  // Dragon Ball Super
];

export const OFFICIAL_HINDI_DUBBED_SET = new Set<number>(OFFICIAL_HINDI_DUBBED_IDS);

export function isOfficialHindiAnime(anilistId: number | string | null | undefined, status?: string): boolean {
  if (status === 'NOT_YET_RELEASED') return false;
  const num = Number(anilistId);
  if (!Number.isInteger(num) || num <= 0) return false;
  return OFFICIAL_HINDI_DUBBED_SET.has(num);
}
