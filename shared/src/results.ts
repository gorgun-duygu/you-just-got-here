// Round results (FR-15). Pure: the server fills them in, the client only renders them.

/** One Guest's line on the results screen. */
export interface GuestResult {
  id: string;
  /** Kept here so a Guest who left before the end still has a name on the screen. */
  nickname: string;
  /** Time into the round (ms) when they escaped, or null if they didn't. */
  escapedAtMs: number | null;
  /** Plates eaten (offers accepted). */
  platesAccepted: number;
  /** Plates the Guest got out of (3 presses in time). With platesAccepted this gives FR-18's refusal success rate. */
  platesRefused: number;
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
