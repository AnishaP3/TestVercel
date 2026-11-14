import { z } from "zod";
import { formatOvers } from "./overs";
import type { InningsState, MatchState } from "./state";

/**
 * Duckworth–Lewis–Stern workflow (PDF Module 7, pp. 14–15).
 *
 * IMPORTANT — this module deliberately ships WITHOUT a resource table. Official DLS resource
 * percentages are published/licensed by the ICC and must be supplied from an authorized source.
 * The engine implements:
 *   • the interruption model (from match events),
 *   • the Standard Edition arithmetic over a pluggable `ResourceTableProvider`,
 *   • clear labelling of every computed figure as PROVISIONAL unless the configured provider
 *     is marked `validated`,
 *   • the manual official-target workflow (`target_set` events) when no engine is available.
 * Nothing here invents an official DLS result.
 */

export interface ResourceTableProvider {
  name: string;
  edition: string;
  /** True only when the table has been validated against an authorized source by the operator. */
  validated: boolean;
  /** Maximum overs the table covers (50 for standard editions). */
  maxOvers: number;
  /** Resource percentage remaining with `ballsRemaining` balls and `wicketsLost` wickets lost. */
  resourcesRemaining(ballsRemaining: number, wicketsLost: number, ballsPerOver: number): number | null;
  /** G50 — average 50-over total used by the Standard Edition when team 2 has more resources. */
  g50?: number;
}

export const ResourceTableJson = z.object({
  name: z.string().min(1),
  edition: z.string().min(1),
  validated: z.boolean().default(false),
  maxOvers: z.number().int().min(1).max(50),
  g50: z.number().int().min(100).max(400).optional(),
  /**
   * Resources remaining, keyed by overs remaining ("50", "49.5" etc. — whole overs or over.ball) then by wickets lost 0–9.
   * Values are percentages (0–100).
   */
  table: z.record(z.string(), z.array(z.number().min(0).max(100)).length(10)),
});
export type ResourceTableJson = z.infer<typeof ResourceTableJson>;

/** Build a provider from a validated JSON table (e.g. loaded from DLS_RESOURCE_TABLE_PATH). */
export function providerFromJson(raw: unknown): ResourceTableProvider {
  const json = ResourceTableJson.parse(raw);
  const byBalls = new Map<number, number[]>();
  for (const [key, row] of Object.entries(json.table)) {
    const [o, b = "0"] = key.split(".");
    byBalls.set(Number(o) * 6 + Number(b), row);
  }
  return {
    name: json.name,
    edition: json.edition,
    validated: json.validated,
    maxOvers: json.maxOvers,
    g50: json.g50,
    resourcesRemaining(ballsRemaining, wicketsLost, ballsPerOver) {
      if (ballsPerOver !== 6) return null; // published tables are 6-ball-over tables
      if (ballsRemaining <= 0 || wicketsLost >= 10) return 0;
      const row = byBalls.get(ballsRemaining);
      if (!row) {
        // Fall back to the nearest whole over below (conservative), if present.
        const whole = Math.floor(ballsRemaining / 6) * 6;
        const alt = byBalls.get(whole);
        if (!alt) return null;
        return alt[Math.min(9, wicketsLost)] ?? null;
      }
      return row[Math.min(9, wicketsLost)] ?? null;
    },
  };
}

export interface DlsInterruptionView {
  sequence: number;
  reason: string;
  atOvers: string;
  score: number;
  wickets: number;
  resumed: boolean;
  revisedOvers: string | null;
}

export interface DlsPanel {
  /** Whether any computation could be performed. */
  available: boolean;
  /** True when the figures come from a validated, authorized table. */
  validated: boolean;
  /** Human-readable status label shown prominently in the UI. */
  label: "OFFICIAL" | "PROVISIONAL" | "UNAVAILABLE";
  provider: { name: string; edition: string } | null;
  reason: string;
  inputs: {
    originalOversBalls: number | null;
    firstInningsScore: number | null;
    currentScore: number | null;
    wicketsLost: number | null;
    ballsBowled: number | null;
    revisedOversBalls: number | null;
    interruptions: DlsInterruptionView[];
  };
  team1Resources: number | null;
  team2Resources: number | null;
  parScore: number | null;
  revisedTarget: number | null;
  runsRequired: number | null;
  ballsRemaining: number | null;
  /** Minimum overs that must be bowled for a result (competition rule; default 20 for 50-over, 5 for T20). */
  minimumOversForResult: number;
  minimumOversSatisfied: boolean | null;
  /** The target currently in force for the chasing innings, and how it was set. */
  adoptedTarget: { target: number; method: string } | null;
  history: string[];
}

export interface DlsOptions {
  provider?: ResourceTableProvider | null;
  /** Competition rule for minimum overs each side must face for a result. */
  minimumOversForResult?: number;
}

function minOversDefault(oversPerInnings: number | null): number {
  if (oversPerInnings === null) return 0;
  if (oversPerInnings >= 40) return 20;
  if (oversPerInnings >= 20) return 5;
  return Math.max(1, Math.ceil(oversPerInnings / 4));
}

/** Resources used by an innings, accounting for interruptions (Standard Edition method). */
export function inningsResourcesUsed(inn: InningsState, provider: ResourceTableProvider, ballsPerOver: number, atBalls?: number, atWickets?: number): number | null {
  const scheduled = inn.scheduledBalls;
  if (scheduled === null) return null;
  const start = provider.resourcesRemaining(Math.min(scheduled, provider.maxOvers * ballsPerOver), 0, ballsPerOver);
  if (start === null) return null;
  let lost = 0;
  for (const i of inn.interruptions) {
    const remainingAtStop = Math.max(0, (i.revisedOversBalls ?? inn.oversLimitBalls ?? scheduled) - i.atBalls);
    // Resources at stoppage are computed with the quota in force *before* the stoppage.
    const quotaBefore = quotaBeforeInterruption(inn, i.sequence, scheduled);
    const remBefore = Math.max(0, quotaBefore - i.atBalls);
    const rStop = provider.resourcesRemaining(remBefore, i.wickets, ballsPerOver);
    const rResume = provider.resourcesRemaining(remainingAtStop, i.wickets, ballsPerOver);
    if (rStop === null || rResume === null) return null;
    lost += Math.max(0, rStop - rResume);
  }
  const balls = atBalls ?? inn.legalBalls;
  const wickets = atWickets ?? inn.wickets;
  const quota = inn.oversLimitBalls ?? scheduled;
  // All out → no resources remain regardless of balls left (covers formats with fewer than 11 players).
  const remainingNow = inn.status === "completed" && inn.endReason === "all_out" ? 0 : Math.max(0, quota - balls);
  const rNow = remainingNow === 0 ? 0 : provider.resourcesRemaining(remainingNow, wickets, ballsPerOver);
  if (rNow === null) return null;
  return Math.max(0, start - lost - rNow);
}

function quotaBeforeInterruption(inn: InningsState, sequence: number, scheduled: number): number {
  let quota = scheduled;
  for (const i of inn.interruptions) {
    if (i.sequence < sequence && i.revisedOversBalls) quota = i.revisedOversBalls;
  }
  return quota;
}

/**
 * Standard Edition target: if R2 < R1, T = floor(S1 × R2 / R1) + 1; if R2 > R1, T = floor(S1 + G50 × (R2 − R1) / 100) + 1.
 */
export function standardEditionTarget(s1: number, r1: number, r2: number, g50: number): number {
  if (r1 <= 0) return s1 + 1;
  if (r2 <= r1) return Math.floor((s1 * r2) / r1) + 1;
  return Math.floor(s1 + (g50 * (r2 - r1)) / 100) + 1;
}

export function buildDlsPanel(state: MatchState, options: DlsOptions = {}): DlsPanel {
  const cfg = state.config;
  const provider = options.provider ?? null;
  const bpo = cfg.ballsPerOver;
  const main = state.innings.filter((i) => !i.isSuperOver);
  const first = main[0] ?? null;
  const second = main[1] ?? null;
  const minimumOversForResult = options.minimumOversForResult ?? minOversDefault(cfg.oversPerInnings);

  const interruptions: DlsInterruptionView[] = main.flatMap((inn) =>
    inn.interruptions.map((i) => ({
      sequence: i.sequence,
      reason: i.reason,
      atOvers: `${formatOvers(i.atBalls, bpo)} (inns ${inn.inningsNumber})`,
      score: i.score,
      wickets: i.wickets,
      resumed: i.resumedAtSequence !== null,
      revisedOvers: i.revisedOversBalls ? formatOvers(i.revisedOversBalls, bpo) : null,
    })),
  );
  const history = state.incidents
    .filter((i) => i.type === "interruption" || i.type === "resume" || i.type === "target_set")
    .map((i) => `#${i.sequence} — ${i.description}`);

  const adoptedTarget = second && second.targetMethod && second.targetMethod !== "standard" && second.target !== null ? { target: second.target, method: second.targetMethod } : null;

  const base: DlsPanel = {
    available: false,
    validated: false,
    label: "UNAVAILABLE",
    provider: provider ? { name: provider.name, edition: provider.edition } : null,
    reason: "",
    inputs: {
      originalOversBalls: cfg.oversPerInnings === null ? null : cfg.oversPerInnings * bpo,
      firstInningsScore: first && first.status === "completed" ? first.runs : null,
      currentScore: second ? second.runs : first ? first.runs : null,
      wicketsLost: second ? second.wickets : first ? first.wickets : null,
      ballsBowled: second ? second.legalBalls : first ? first.legalBalls : null,
      revisedOversBalls: second ? second.oversLimitBalls : first ? first.oversLimitBalls : null,
      interruptions,
    },
    team1Resources: null,
    team2Resources: null,
    parScore: null,
    revisedTarget: null,
    runsRequired: null,
    ballsRemaining: second && second.oversLimitBalls !== null ? Math.max(0, second.oversLimitBalls - second.legalBalls) : null,
    minimumOversForResult,
    minimumOversSatisfied: second && second.oversLimitBalls !== null ? second.legalBalls >= minimumOversForResult * bpo || second.status === "completed" : null,
    adoptedTarget,
    history,
  };

  if (cfg.oversPerInnings === null) return { ...base, reason: "DLS applies to limited-overs matches only." };
  if (!provider) {
    return {
      ...base,
      reason:
        "No DLS resource table is configured. Record the interruption and revised overs here, then enter the officially adopted target (manual official entry). Computed par scores are unavailable until an authorized table is configured (DLS_RESOURCE_TABLE_PATH).",
    };
  }
  if (bpo !== 6) return { ...base, reason: "The configured resource table supports 6-ball overs only." };
  if (cfg.oversPerInnings > provider.maxOvers) return { ...base, reason: `The configured table covers up to ${provider.maxOvers} overs.` };
  if (!first) return { ...base, reason: "The match has not started." };

  const g50 = provider.g50 ?? 245;
  const label: DlsPanel["label"] = provider.validated ? "OFFICIAL" : "PROVISIONAL";
  const reasonPrefix = provider.validated ? `Computed with ${provider.name} (${provider.edition}).` : `PROVISIONAL — computed with ${provider.name} (${provider.edition}), which has not been validated against an authorized source. Confirm the official target with the match officials before adopting it.`;

  if (first.status !== "completed") {
    // First innings in progress: show resources used so far (informational).
    const r1 = inningsResourcesUsed(first, provider, bpo);
    return { ...base, available: r1 !== null, validated: provider.validated, label: r1 === null ? "UNAVAILABLE" : label, team1Resources: r1 === null ? null : Math.round(r1 * 10) / 10, reason: r1 === null ? "Resource lookup failed for the current state." : `${reasonPrefix} First innings in progress — team 1 has used ${Math.round(r1 * 10) / 10}% of its resources so far.` };
  }

  const r1 = inningsResourcesUsed(first, provider, bpo);
  if (r1 === null) return { ...base, reason: "Resource lookup failed for the first innings." };
  if (!second) {
    return { ...base, available: true, validated: provider.validated, label, team1Resources: Math.round(r1 * 10) / 10, reason: `${reasonPrefix} Awaiting the second innings. If the second innings is reduced, the revised target will appear here.` };
  }
  // Team 2 total resources available (accounting for their own interruptions) = start − lost; par uses resources used so far.
  const scheduled2 = second.scheduledBalls ?? cfg.oversPerInnings * bpo;
  const start2 = provider.resourcesRemaining(Math.min(scheduled2, provider.maxOvers * bpo), 0, bpo) ?? 0;
  let lost2 = 0;
  for (const i of second.interruptions) {
    const quotaBefore = quotaBeforeInterruption(second, i.sequence, scheduled2);
    const rStop = provider.resourcesRemaining(Math.max(0, quotaBefore - i.atBalls), i.wickets, bpo);
    const rResume = provider.resourcesRemaining(Math.max(0, (i.revisedOversBalls ?? quotaBefore) - i.atBalls), i.wickets, bpo);
    if (rStop !== null && rResume !== null) lost2 += Math.max(0, rStop - rResume);
  }
  const r2 = Math.max(0, start2 - lost2);
  const s1 = first.runs;
  const revisedTarget = standardEditionTarget(s1, r1, r2, g50);
  const used2 = inningsResourcesUsed(second, provider, bpo);
  const parScore = used2 === null ? null : Math.floor((s1 * used2) / r1);
  const runsRequired = Math.max(0, revisedTarget - second.runs);

  return {
    ...base,
    available: true,
    validated: provider.validated,
    label,
    team1Resources: Math.round(r1 * 10) / 10,
    team2Resources: Math.round(r2 * 10) / 10,
    parScore,
    revisedTarget,
    runsRequired,
    reason: `${reasonPrefix} ${second.interruptions.length === 0 && r2 >= r1 ? "No reduction affects team 2 so far; the target equals the standard target." : `Team 2 has ${Math.round(r2 * 10) / 10}% resources vs team 1's ${Math.round(r1 * 10) / 10}%.`}`,
  };
}

/**
 * Hypothetical scenario: "what if the second innings were reduced to N overs now?" —
 * never writes to match state; results are always labelled hypothetical.
 */
export function dlsScenario(state: MatchState, options: DlsOptions & { revisedOversBalls: number; atBalls?: number; wicketsLost?: number }): { hypothetical: true; label: DlsPanel["label"]; revisedTarget: number | null; parScoreNow: number | null; reason: string } {
  const provider = options.provider ?? null;
  const cfg = state.config;
  const bpo = cfg.ballsPerOver;
  const main = state.innings.filter((i) => !i.isSuperOver);
  const first = main[0];
  const second = main[1];
  if (!provider) return { hypothetical: true, label: "UNAVAILABLE", revisedTarget: null, parScoreNow: null, reason: "No DLS resource table configured — scenario calculations are unavailable. Use manual official target entry." };
  if (!first || first.status !== "completed" || cfg.oversPerInnings === null || bpo !== 6) return { hypothetical: true, label: "UNAVAILABLE", revisedTarget: null, parScoreNow: null, reason: "Scenario requires a completed first innings in a 6-ball-over limited-overs match." };
  const r1 = inningsResourcesUsed(first, provider, bpo);
  if (r1 === null) return { hypothetical: true, label: "UNAVAILABLE", revisedTarget: null, parScoreNow: null, reason: "Resource lookup failed." };
  const scheduled2 = cfg.oversPerInnings * bpo;
  const atBalls = options.atBalls ?? second?.legalBalls ?? 0;
  const wickets = options.wicketsLost ?? second?.wickets ?? 0;
  const start2 = provider.resourcesRemaining(scheduled2, 0, bpo) ?? 0;
  const rStop = provider.resourcesRemaining(Math.max(0, (second?.oversLimitBalls ?? scheduled2) - atBalls), wickets, bpo) ?? 0;
  const rResume = provider.resourcesRemaining(Math.max(0, options.revisedOversBalls - atBalls), wickets, bpo) ?? 0;
  const r2 = Math.max(0, start2 - Math.max(0, rStop - rResume));
  const target = standardEditionTarget(first.runs, r1, r2, provider.g50 ?? 245);
  const used2 = Math.max(0, start2 - rStop);
  const par = Math.floor((first.runs * used2) / r1);
  return {
    hypothetical: true,
    label: provider.validated ? "OFFICIAL" : "PROVISIONAL",
    revisedTarget: target,
    parScoreNow: par,
    reason: `HYPOTHETICAL (${provider.validated ? "validated table" : "provisional table"}): if the chase is reduced to ${formatOvers(options.revisedOversBalls, bpo)} overs at ${formatOvers(atBalls, bpo)} overs with ${wickets} wicket(s) down, the target would be ${target} and the par score now ${par}. This is not an official decision.`,
  };
}
