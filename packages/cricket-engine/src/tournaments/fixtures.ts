import type { FixtureStage, TournamentType } from "@smart-cricket/types";
import { createRng, shuffle } from "../random";

/** A slot is either a concrete team or a reference resolved when earlier fixtures complete. */
export type FixtureSlot =
  | { kind: "team"; teamId: string }
  | { kind: "winner"; fixtureKey: string }
  | { kind: "loser"; fixtureKey: string }
  | { kind: "group_position"; groupKey: string; position: number }
  | { kind: "league_position"; position: number }
  | { kind: "bye" };

export interface FixtureSpec {
  key: string;
  stage: FixtureStage;
  round: number;
  order: number;
  groupKey: string | null;
  teamA: FixtureSlot;
  teamB: FixtureSlot;
  label: string;
}

export interface GroupSpec {
  key: string;
  teamIds: string[];
}

export interface GenerateFixturesArgs {
  type: TournamentType;
  teamIds: string[];
  groupCount?: number;
  advancingPerGroup?: number;
  legs?: 1 | 2;
  seed?: number;
}

export interface FixturePlan {
  type: TournamentType;
  groups: GroupSpec[];
  fixtures: FixtureSpec[];
  warnings: string[];
}

/* ───────────────────────────── round robin ───────────────────────────── */

/** Circle method; a "bye" placeholder is inserted for odd team counts. */
export function roundRobinPairs(teamIds: readonly string[], legs: 1 | 2 = 1): { round: number; a: string; b: string }[] {
  const ids = [...teamIds];
  if (ids.length < 2) return [];
  const BYE = "__bye__";
  if (ids.length % 2 === 1) ids.push(BYE);
  const n = ids.length;
  const rounds = n - 1;
  const half = n / 2;
  const pairs: { round: number; a: string; b: string }[] = [];
  let rotation = [...ids];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = rotation[i]!;
      const b = rotation[n - 1 - i]!;
      if (a === BYE || b === BYE) continue;
      // Alternate home/away by round for fairness
      pairs.push(r % 2 === 0 ? { round: r + 1, a, b } : { round: r + 1, a: b, b: a });
    }
    const fixed = rotation[0]!;
    const rest = rotation.slice(1);
    rest.unshift(rest.pop()!);
    rotation = [fixed, ...rest];
  }
  if (legs === 2) {
    const second = pairs.map((p) => ({ round: p.round + rounds, a: p.b, b: p.a }));
    return [...pairs, ...second];
  }
  return pairs;
}

/* ───────────────────────────── knockout ───────────────────────────── */

function stageForRoundSize(size: number): FixtureStage {
  switch (size) {
    case 2:
      return "final";
    case 4:
      return "semi_final";
    case 8:
      return "quarter_final";
    case 16:
      return "round_of_16";
    default:
      return "round_of_32";
  }
}

/** Standard seeded bracket (1 v N, 2 v N−1 …) with byes for the top seeds when not a power of two. */
export function knockoutBracket(seeds: readonly FixtureSlot[], keyPrefix = "KO", startRound = 1): FixtureSpec[] {
  const n = seeds.length;
  if (n < 2) return [];
  const size = 2 ** Math.ceil(Math.log2(n));
  const slots: FixtureSlot[] = [...seeds];
  while (slots.length < size) slots.push({ kind: "bye" });
  const order = bracketOrder(size);
  const seeded = order.map((i) => slots[i]!);
  const fixtures: FixtureSpec[] = [];
  let current: FixtureSlot[] = seeded;
  let round = startRound;
  let roundSize = size;
  while (current.length > 1) {
    const next: FixtureSlot[] = [];
    const stage = stageForRoundSize(roundSize);
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i]!;
      const b = current[i + 1]!;
      const key = `${keyPrefix}-R${round}-M${i / 2 + 1}`;
      if (a.kind === "bye" && b.kind !== "bye") {
        next.push(b);
        continue;
      }
      if (b.kind === "bye" && a.kind !== "bye") {
        next.push(a);
        continue;
      }
      fixtures.push({ key, stage, round, order: i / 2 + 1, groupKey: null, teamA: a, teamB: b, label: labelFor(stage, i / 2 + 1, roundSize) });
      next.push({ kind: "winner", fixtureKey: key });
    }
    current = next;
    round += 1;
    roundSize /= 2;
  }
  return fixtures;
}

function bracketOrder(size: number): number[] {
  // Produces seed positions so that 1 plays last seed, 2 plays second-last etc.
  let order = [0, 1];
  while (order.length < size) {
    const len = order.length * 2;
    const next: number[] = [];
    for (const s of order) {
      next.push(s);
      next.push(len - 1 - s);
    }
    order = next;
  }
  return order;
}

function labelFor(stage: FixtureStage, order: number, roundSize: number): string {
  if (stage === "final") return "Final";
  if (stage === "semi_final") return `Semi-final ${order}`;
  if (stage === "quarter_final") return `Quarter-final ${order}`;
  return `Round of ${roundSize} — match ${order}`;
}

/* ───────────────────────────── league + playoffs ───────────────────────────── */

/** IPL-style playoffs for 4 qualifiers; semi-finals + final for 4 when `style` = "semis"; final only for 2. */
export function playoffFixtures(qualifiers: number, source: (position: number) => FixtureSlot, keyPrefix = "PO", style: "ipl" | "semis" = "ipl"): FixtureSpec[] {
  if (qualifiers <= 2) {
    return [{ key: `${keyPrefix}-FINAL`, stage: "final", round: 1, order: 1, groupKey: null, teamA: source(1), teamB: source(2), label: "Final" }];
  }
  if (qualifiers === 3) {
    return [
      { key: `${keyPrefix}-Q1`, stage: "qualifier_1", round: 1, order: 1, groupKey: null, teamA: source(2), teamB: source(3), label: "Qualifier" },
      { key: `${keyPrefix}-FINAL`, stage: "final", round: 2, order: 1, groupKey: null, teamA: source(1), teamB: { kind: "winner", fixtureKey: `${keyPrefix}-Q1` }, label: "Final" },
    ];
  }
  if (style === "semis" || qualifiers > 4) {
    const seeds: FixtureSlot[] = Array.from({ length: qualifiers }, (_, i) => source(i + 1));
    return knockoutBracket(seeds, keyPrefix);
  }
  return [
    { key: `${keyPrefix}-Q1`, stage: "qualifier_1", round: 1, order: 1, groupKey: null, teamA: source(1), teamB: source(2), label: "Qualifier 1" },
    { key: `${keyPrefix}-ELIM`, stage: "eliminator", round: 1, order: 2, groupKey: null, teamA: source(3), teamB: source(4), label: "Eliminator" },
    { key: `${keyPrefix}-Q2`, stage: "qualifier_2", round: 2, order: 1, groupKey: null, teamA: { kind: "loser", fixtureKey: `${keyPrefix}-Q1` }, teamB: { kind: "winner", fixtureKey: `${keyPrefix}-ELIM` }, label: "Qualifier 2" },
    { key: `${keyPrefix}-FINAL`, stage: "final", round: 3, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: `${keyPrefix}-Q1` }, teamB: { kind: "winner", fixtureKey: `${keyPrefix}-Q2` }, label: "Final" },
  ];
}

/* ───────────────────────────── double elimination ───────────────────────────── */

/** Double elimination for 4 or 8 teams (power of two); larger brackets fall back to a warning + single knockout. */
export function doubleElimination(teamIds: readonly string[], seed = 1): { fixtures: FixtureSpec[]; warnings: string[] } {
  const warnings: string[] = [];
  const n = teamIds.length;
  if (n !== 4 && n !== 8) {
    warnings.push(`Double elimination is generated for 4 or 8 teams; ${n} teams fall back to a single-elimination bracket.`);
    return { fixtures: knockoutBracket(teamIds.map((t) => ({ kind: "team", teamId: t })), "KO"), warnings };
  }
  const rng = createRng(seed);
  const order = shuffle(teamIds, rng);
  const fixtures: FixtureSpec[] = [];
  const W = (r: number, m: number) => `WB-R${r}-M${m}`;
  const L = (r: number, m: number) => `LB-R${r}-M${m}`;
  // Winners bracket
  const wb1Count = n / 2;
  for (let m = 1; m <= wb1Count; m++) {
    fixtures.push({ key: W(1, m), stage: "winners_bracket", round: 1, order: m, groupKey: null, teamA: { kind: "team", teamId: order[(m - 1) * 2]! }, teamB: { kind: "team", teamId: order[(m - 1) * 2 + 1]! }, label: `Winners R1 M${m}` });
  }
  let wbPrev = wb1Count;
  let wbRound = 1;
  while (wbPrev > 1) {
    wbRound += 1;
    for (let m = 1; m <= wbPrev / 2; m++) {
      fixtures.push({ key: W(wbRound, m), stage: "winners_bracket", round: wbRound, order: m, groupKey: null, teamA: { kind: "winner", fixtureKey: W(wbRound - 1, m * 2 - 1) }, teamB: { kind: "winner", fixtureKey: W(wbRound - 1, m * 2) }, label: `Winners R${wbRound} M${m}` });
    }
    wbPrev /= 2;
  }
  // Losers bracket
  if (n === 4) {
    fixtures.push({ key: L(1, 1), stage: "losers_bracket", round: 1, order: 1, groupKey: null, teamA: { kind: "loser", fixtureKey: W(1, 1) }, teamB: { kind: "loser", fixtureKey: W(1, 2) }, label: "Losers R1" });
    fixtures.push({ key: L(2, 1), stage: "losers_bracket", round: 2, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: L(1, 1) }, teamB: { kind: "loser", fixtureKey: W(2, 1) }, label: "Losers Final" });
    fixtures.push({ key: "GF", stage: "grand_final", round: 3, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: W(2, 1) }, teamB: { kind: "winner", fixtureKey: L(2, 1) }, label: "Grand Final" });
  } else {
    fixtures.push({ key: L(1, 1), stage: "losers_bracket", round: 1, order: 1, groupKey: null, teamA: { kind: "loser", fixtureKey: W(1, 1) }, teamB: { kind: "loser", fixtureKey: W(1, 2) }, label: "Losers R1 M1" });
    fixtures.push({ key: L(1, 2), stage: "losers_bracket", round: 1, order: 2, groupKey: null, teamA: { kind: "loser", fixtureKey: W(1, 3) }, teamB: { kind: "loser", fixtureKey: W(1, 4) }, label: "Losers R1 M2" });
    fixtures.push({ key: L(2, 1), stage: "losers_bracket", round: 2, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: L(1, 1) }, teamB: { kind: "loser", fixtureKey: W(2, 2) }, label: "Losers R2 M1" });
    fixtures.push({ key: L(2, 2), stage: "losers_bracket", round: 2, order: 2, groupKey: null, teamA: { kind: "winner", fixtureKey: L(1, 2) }, teamB: { kind: "loser", fixtureKey: W(2, 1) }, label: "Losers R2 M2" });
    fixtures.push({ key: L(3, 1), stage: "losers_bracket", round: 3, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: L(2, 1) }, teamB: { kind: "winner", fixtureKey: L(2, 2) }, label: "Losers R3" });
    fixtures.push({ key: L(4, 1), stage: "losers_bracket", round: 4, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: L(3, 1) }, teamB: { kind: "loser", fixtureKey: W(3, 1) }, label: "Losers Final" });
    fixtures.push({ key: "GF", stage: "grand_final", round: 5, order: 1, groupKey: null, teamA: { kind: "winner", fixtureKey: W(3, 1) }, teamB: { kind: "winner", fixtureKey: L(4, 1) }, label: "Grand Final" });
  }
  return { fixtures, warnings };
}

/* ───────────────────────────── plan ───────────────────────────── */

/** Snake-seed teams into groups. */
export function makeGroups(teamIds: readonly string[], groupCount: number): GroupSpec[] {
  const groups: GroupSpec[] = Array.from({ length: groupCount }, (_, i) => ({ key: String.fromCharCode(65 + i), teamIds: [] }));
  teamIds.forEach((t, index) => {
    const cycle = Math.floor(index / groupCount);
    const pos = index % groupCount;
    const g = cycle % 2 === 0 ? pos : groupCount - 1 - pos;
    groups[g]!.teamIds.push(t);
  });
  return groups;
}

export function generateFixturePlan(args: GenerateFixturesArgs): FixturePlan {
  const warnings: string[] = [];
  const rng = createRng(args.seed ?? 1);
  const teams = shuffle(args.teamIds, rng);
  if (teams.length < 2) return { type: args.type, groups: [], fixtures: [], warnings: ["At least two teams are required"] };
  const legs = args.legs ?? 1;

  switch (args.type) {
    case "round_robin":
    case "custom": {
      const pairs = roundRobinPairs(teams, legs);
      return {
        type: args.type,
        groups: [{ key: "League", teamIds: teams }],
        fixtures: pairs.map((p, i) => ({ key: `RR-${i + 1}`, stage: "league", round: p.round, order: i + 1, groupKey: null, teamA: { kind: "team", teamId: p.a }, teamB: { kind: "team", teamId: p.b }, label: `Round ${p.round}` })),
        warnings,
      };
    }
    case "knockout":
      return { type: args.type, groups: [], fixtures: knockoutBracket(teams.map((t) => ({ kind: "team", teamId: t }))), warnings };
    case "league_playoffs": {
      const pairs = roundRobinPairs(teams, legs);
      const league: FixtureSpec[] = pairs.map((p, i) => ({ key: `RR-${i + 1}`, stage: "league", round: p.round, order: i + 1, groupKey: null, teamA: { kind: "team", teamId: p.a }, teamB: { kind: "team", teamId: p.b }, label: `Round ${p.round}` }));
      const qualifiers = Math.min(teams.length, Math.max(2, args.advancingPerGroup ?? 4));
      const lastRound = Math.max(0, ...pairs.map((p) => p.round));
      const playoffs = playoffFixtures(qualifiers, (pos) => ({ kind: "league_position", position: pos }), "PO", qualifiers === 4 ? "ipl" : "semis").map((f) => ({ ...f, round: f.round + lastRound }));
      return { type: args.type, groups: [{ key: "League", teamIds: teams }], fixtures: [...league, ...playoffs], warnings };
    }
    case "group_stage": {
      const groupCount = Math.max(1, Math.min(args.groupCount ?? 2, Math.floor(teams.length / 2)));
      const groups = makeGroups(teams, groupCount);
      const fixtures: FixtureSpec[] = [];
      let maxRound = 0;
      for (const g of groups) {
        const pairs = roundRobinPairs(g.teamIds, legs);
        pairs.forEach((p, i) => {
          fixtures.push({ key: `G${g.key}-${i + 1}`, stage: "group", round: p.round, order: fixtures.length + 1, groupKey: g.key, teamA: { kind: "team", teamId: p.a }, teamB: { kind: "team", teamId: p.b }, label: `Group ${g.key} — Round ${p.round}` });
          maxRound = Math.max(maxRound, p.round);
        });
      }
      const adv = Math.max(1, args.advancingPerGroup ?? 2);
      const seeds: FixtureSlot[] = [];
      // Cross-seed: A1 v B2, B1 v A2 … by interleaving positions.
      for (let pos = 1; pos <= adv; pos++) {
        groups.forEach((g, gi) => {
          const slot: FixtureSlot = { kind: "group_position", groupKey: g.key, position: pos };
          if (pos % 2 === 1) seeds.push(slot);
          else seeds.splice(seeds.length - gi, 0, slot);
        });
      }
      const playoffs = knockoutBracket(seeds, "KO", maxRound + 1);
      if (groupCount === 1) warnings.push("Only one group was created; consider round_robin or league_playoffs.");
      return { type: args.type, groups, fixtures: [...fixtures, ...playoffs], warnings };
    }
    case "double_elimination": {
      const de = doubleElimination(teams, args.seed ?? 1);
      return { type: args.type, groups: [], fixtures: de.fixtures, warnings: [...warnings, ...de.warnings] };
    }
    default:
      return { type: args.type, groups: [], fixtures: [], warnings: ["Unsupported tournament type"] };
  }
}

/** Assign dates and venues to fixtures in order (ground allocation round-robin). */
export function scheduleFixtures<T extends { round: number; order: number }>(
  fixtures: readonly T[],
  options: { startAt: Date; intervalHours: number; matchesPerDay: number; venueIds: readonly string[] },
): (T & { scheduledAt: string; venueId: string | null })[] {
  const sorted = [...fixtures].sort((a, b) => a.round - b.round || a.order - b.order);
  const out: (T & { scheduledAt: string; venueId: string | null })[] = [];
  let dayIndex = 0;
  let slotInDay = 0;
  sorted.forEach((f, i) => {
    if (slotInDay >= options.matchesPerDay) {
      slotInDay = 0;
      dayIndex += 1;
    }
    const at = new Date(options.startAt.getTime() + dayIndex * 24 * 3600 * 1000 + slotInDay * options.intervalHours * 3600 * 1000);
    const venueId = options.venueIds.length > 0 ? options.venueIds[i % options.venueIds.length]! : null;
    out.push({ ...f, scheduledAt: at.toISOString(), venueId });
    slotInDay += 1;
  });
  return out;
}
