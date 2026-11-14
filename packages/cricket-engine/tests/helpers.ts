import type { DeliveryPayload, MatchConfig, ScoringEventPayload, WicketPayload } from "@smart-cricket/types";
import type { EngineEvent } from "../src";

export const TEAM_A = "11111111-1111-4111-8111-111111111111";
export const TEAM_B = "22222222-2222-4222-8222-222222222222";
export const MATCH_ID = "33333333-3333-4333-8333-333333333333";

/** Deterministic player ids: A1..A11 and B1..B11 as UUIDs. */
export const A = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
export const B = (n: number) => `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, "0")}`;

export const NAMES: Record<string, string> = {};
for (let i = 1; i <= 11; i++) {
  NAMES[A(i)] = `A${i}`;
  NAMES[B(i)] = `B${i}`;
}
export const resolve = (id: string) => NAMES[id] ?? id.slice(0, 4);
export const teamName = (id: string) => (id === TEAM_A ? "Team A" : id === TEAM_B ? "Team B" : id);

export function t20Config(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    matchId: MATCH_ID,
    format: "t20",
    teamAId: TEAM_A,
    teamBId: TEAM_B,
    oversPerInnings: 20,
    ballsPerOver: 6,
    playersPerSide: 11,
    inningsPerSide: 1,
    maxOversPerBowler: 4,
    freeHitOnNoBall: true,
    noBallRuns: 1,
    wideRuns: 1,
    superOverOnTie: false,
    superOverBalls: 6,
    modifiers: {},
    ...overrides,
  };
}

/** Fluent event builder that assigns sequences and tracks who's at the crease for convenience. */
export class Script {
  events: EngineEvent[] = [];
  private seq = 0;
  striker: string;
  nonStriker: string;
  bowler: string;
  innings = 1;
  constructor(striker = A(1), nonStriker = A(2), bowler = B(1)) {
    this.striker = striker;
    this.nonStriker = nonStriker;
    this.bowler = bowler;
  }
  push(payload: ScoringEventPayload): this {
    this.seq += 1;
    this.events.push({ sequence: this.seq, payload });
    return this;
  }
  toss(won = TEAM_A, decision: "bat" | "bowl" = "bat"): this {
    return this.push({ type: "toss", wonByTeamId: won, decision });
  }
  startInnings(n: number, batting: string, bowling: string, opts: Partial<{ isSuperOver: boolean; oversLimitBalls: number | null; isFollowOn: boolean }> = {}): this {
    this.innings = n;
    return this.push({ type: "innings_start", inningsNumber: n, battingTeamId: batting, bowlingTeamId: bowling, isSuperOver: opts.isSuperOver ?? false, isFollowOn: opts.isFollowOn ?? false, oversLimitBalls: opts.oversLimitBalls ?? null });
  }
  openers(striker: string, nonStriker: string, bowler: string): this {
    this.striker = striker;
    this.nonStriker = nonStriker;
    this.bowler = bowler;
    this.push({ type: "batter_in", inningsNumber: this.innings, batterId: striker, end: "striker" });
    this.push({ type: "batter_in", inningsNumber: this.innings, batterId: nonStriker, end: "non_striker" });
    this.push({ type: "bowler_change", inningsNumber: this.innings, bowlerId: bowler, midOver: false });
    return this;
  }
  /** Record a delivery and update local crease tracking (mirrors engine rotation rules). */
  ball(partial: Partial<Omit<DeliveryPayload, "type" | "inningsNumber" | "strikerId" | "nonStrikerId" | "bowlerId">> & { wicket?: WicketPayload | null } = {}): this {
    const payload: DeliveryPayload = {
      type: "delivery",
      inningsNumber: this.innings,
      strikerId: this.striker,
      nonStrikerId: this.nonStriker,
      bowlerId: this.bowler,
      batRuns: partial.batRuns ?? 0,
      extraType: partial.extraType ?? "none",
      extraRuns: partial.extraRuns ?? 0,
      isFour: partial.isFour ?? false,
      isSix: partial.isSix ?? false,
      wicket: partial.wicket ?? null,
      ...(partial.commentary ? { commentary: partial.commentary } : {}),
    };
    this.push(payload);
    const runsRun = payload.isFour || payload.isSix ? 0 : payload.extraType === "wide" ? payload.extraRuns : payload.batRuns + (payload.extraType === "none" ? 0 : payload.extraRuns);
    let swap = runsRun % 2 === 1;
    if (payload.wicket && (payload.wicket.type === "caught" || payload.wicket.type === "caught_and_bowled") && payload.wicket.batsmenCrossed) swap = !swap;
    if (swap) [this.striker, this.nonStriker] = [this.nonStriker, this.striker];
    if (payload.wicket) {
      if (this.striker === payload.wicket.batterOutId) this.striker = "";
      else if (this.nonStriker === payload.wicket.batterOutId) this.nonStriker = "";
    }
    return this;
  }
  runs(n: number): this {
    return this.ball({ batRuns: n, isFour: n === 4 ? true : false, isSix: n === 6 });
  }
  dot(): this {
    return this.ball();
  }
  four(): this {
    return this.ball({ batRuns: 4, isFour: true });
  }
  six(): this {
    return this.ball({ batRuns: 6, isSix: true });
  }
  wide(extra = 0): this {
    return this.ball({ extraType: "wide", extraRuns: extra });
  }
  noBall(batRuns = 0, extra = 0): this {
    return this.ball({ extraType: "no_ball", batRuns, extraRuns: extra });
  }
  byes(n: number): this {
    return this.ball({ extraType: "bye", extraRuns: n });
  }
  legByes(n: number): this {
    return this.ball({ extraType: "leg_bye", extraRuns: n });
  }
  /** Dismiss the striker (or given batter) and bring the next batter in at the vacated end. */
  out(type: WicketPayload["type"], opts: { batterOutId?: string; fielderIds?: string[]; isDirectHit?: boolean; batRuns?: number; extraType?: DeliveryPayload["extraType"]; extraRuns?: number; nextBatter?: string; batsmenCrossed?: boolean } = {}): this {
    const batterOutId = opts.batterOutId ?? this.striker;
    this.ball({ batRuns: opts.batRuns ?? 0, extraType: opts.extraType ?? "none", extraRuns: opts.extraRuns ?? 0, wicket: { type, batterOutId, fielderIds: opts.fielderIds ?? [], isDirectHit: opts.isDirectHit, batsmenCrossed: opts.batsmenCrossed } });
    if (opts.nextBatter) this.batterIn(opts.nextBatter);
    return this;
  }
  batterIn(batterId: string, end?: "striker" | "non_striker"): this {
    this.push({ type: "batter_in", inningsNumber: this.innings, batterId, ...(end ? { end } : {}) });
    if (end === "striker" || (!end && this.striker === "")) this.striker = batterId;
    else this.nonStriker = batterId;
    return this;
  }
  /** Call at the end of each over to swap local ends and set the next bowler. */
  endOver(nextBowler: string): this {
    [this.striker, this.nonStriker] = [this.nonStriker, this.striker];
    this.bowler = nextBowler;
    this.push({ type: "bowler_change", inningsNumber: this.innings, bowlerId: nextBowler, midOver: false });
    return this;
  }
  /** Bowl a full over of dots, alternating bowlers automatically. */
  dotOver(nextBowler: string): this {
    for (let i = 0; i < 6; i++) this.dot();
    return this.endOver(nextBowler);
  }
}

/** Standard two-innings T20 setup with openers in place for innings 1. */
export function startT20(): Script {
  return new Script().toss().startInnings(1, TEAM_A, TEAM_B).openers(A(1), A(2), B(1));
}
