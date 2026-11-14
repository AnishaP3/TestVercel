/**
 * Overs are always stored as balls. These helpers convert for display and parsing.
 */

export function ballsToOvers(balls: number, ballsPerOver = 6): { overs: number; balls: number } {
  if (balls < 0 || !Number.isFinite(balls)) return { overs: 0, balls: 0 };
  return { overs: Math.floor(balls / ballsPerOver), balls: balls % ballsPerOver };
}

/** "17.4" style display. */
export function formatOvers(balls: number, ballsPerOver = 6): string {
  const { overs, balls: rem } = ballsToOvers(balls, ballsPerOver);
  return rem === 0 ? `${overs}` : `${overs}.${rem}`;
}

/** Parse "17.4" (cricket notation) into balls. Throws on invalid input. */
export function parseOvers(input: string | number, ballsPerOver = 6): number {
  const text = String(input).trim();
  if (!/^\d+(\.\d)?$/.test(text)) throw new Error(`Invalid overs notation: ${input}`);
  const [o, b = "0"] = text.split(".");
  const rem = Number(b);
  if (rem >= ballsPerOver) throw new Error(`Ball component must be < ${ballsPerOver}: ${input}`);
  return Number(o) * ballsPerOver + rem;
}

/** Decimal overs (17.4 → 17.666…) used for run-rate arithmetic. */
export function ballsToDecimalOvers(balls: number, ballsPerOver = 6): number {
  return balls / ballsPerOver;
}

export function runRate(runs: number, balls: number, ballsPerOver = 6): number | null {
  if (balls <= 0) return null;
  return round2(runs / (balls / ballsPerOver));
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}
