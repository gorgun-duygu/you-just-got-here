// Round results (FR-15). Pure: the server fills them in, the client only renders them.

/** One Guest's line on the results screen. */
export interface GuestResult {
  id: string;
  /** Kept here so a Guest who left before the end still has a name on the screen. */
  nickname: string;
  /** Their player colour at the start of the round (index into PLAYER_COLORS), kept for a Guest who left. */
  colorIndex: number;
  /** Time into the round (ms) when they escaped, or null if they didn't. */
  escapedAtMs: number | null;
  /** Plates offered to this Guest that were decided (eaten, refused or rescued). offers = platesAccepted + platesRefused + platesRescued (FR-19). */
  offers: number;
  /** Plates eaten (offers accepted). */
  platesAccepted: number;
  /** Plates the Guest got out of (3 presses in time). platesRefused / offers is FR-18's refusal success rate. */
  platesRefused: number;
  /** This Guest's plates a friend cancelled with a compliment: neither eaten nor refused (FR-19). */
  platesRescued: number;
  /** Compliments this Guest landed on the Host (FR-19). */
  compliments: number;
  /** Rescues this Guest made: compliments that cancelled a friend's plate (FR-19). */
  rescues: number;
  /** Every "No, thank you!" the server counted (at most 3 per plate, including on plates eaten in the end). For the fun stat. */
  noThankYous: number;
}

export interface FunStat {
  id: string;
  noThankYous: number;
}

/** "Most polite: Elif said 'No, thank you!' 6 times". Null when nobody said it or the top spot is shared. */
export function mostPolite(guests: readonly Pick<GuestResult, 'id' | 'noThankYous'>[]): FunStat | null {
  const top = Math.max(0, ...guests.map((g) => g.noThankYous));
  if (top <= 0) return null;
  const leaders = guests.filter((g) => g.noThankYous === top);
  return leaders.length === 1 ? { id: leaders[0]!.id, noThankYous: top } : null;
}

export interface BestFriendStat {
  id: string;
  rescues: number;
}

/** "Best friend: Maya — 2 rescues" (FR-19). Null when nobody rescued anyone or the top spot is shared. */
export function bestFriend(guests: readonly Pick<GuestResult, 'id' | 'rescues'>[]): BestFriendStat | null {
  const top = Math.max(0, ...guests.map((g) => g.rescues));
  if (top <= 0) return null;
  const leaders = guests.filter((g) => g.rescues === top);
  return leaders.length === 1 ? { id: leaders[0]!.id, rescues: top } : null;
}

/** FR-19 stats rule: every decided offer was eaten, refused or rescued — exactly one of them. */
export const offersBalance = (g: Pick<GuestResult, 'offers' | 'platesAccepted' | 'platesRefused' | 'platesRescued'>): boolean =>
  g.offers === g.platesAccepted + g.platesRefused + g.platesRescued;
