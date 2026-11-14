import type { FormatGeneratorInput, FormatModifiers, FormatRule, GeneratedFormat, RuleVariationLevel } from "@smart-cricket/types";
import { createRng, pick, randomSeed, shuffle } from "../random";
import { FORMAT_RULES, FORMAT_RULE_MAP } from "./rules";

const VARIATION_RANK: Record<RuleVariationLevel, number> = { classic: 0, light: 1, wild: 2 };

export interface RuleSetValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** Deterministic compatibility validation for an arbitrary set of rule IDs. */
export function validateRuleSet(ruleIds: readonly string[], context: { playersPerSide: number; oversPerInnings: number }): RuleSetValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ids = new Set(ruleIds);
  const rules: FormatRule[] = [];
  for (const id of ruleIds) {
    const r = FORMAT_RULE_MAP.get(id);
    if (!r) errors.push(`Unknown rule "${id}"`);
    else rules.push(r);
  }
  if (new Set(ruleIds).size !== ruleIds.length) errors.push("Duplicate rules");
  const structureRules = rules.filter((r) => r.category === "structure" && r.configOverrides.ballsPerOver !== undefined);
  if (structureRules.length > 1) errors.push("Only one over-length rule is allowed");
  for (const r of rules) {
    for (const inc of r.incompatibleWith) if (ids.has(inc)) errors.push(`"${r.title}" is incompatible with "${FORMAT_RULE_MAP.get(inc)?.title ?? inc}"`);
    for (const req of r.requires) if (!ids.has(req)) errors.push(`"${r.title}" requires "${FORMAT_RULE_MAP.get(req)?.title ?? req}"`);
    if (r.minPlayersPerSide !== undefined && context.playersPerSide < r.minPlayersPerSide) errors.push(`"${r.title}" needs at least ${r.minPlayersPerSide} players per side`);
    if (r.maxPlayersPerSide !== undefined && context.playersPerSide > r.maxPlayersPerSide) errors.push(`"${r.title}" is only for ${r.maxPlayersPerSide} or fewer players per side`);
    if (r.minOvers !== undefined && context.oversPerInnings < r.minOvers) errors.push(`"${r.title}" needs at least ${r.minOvers} overs`);
    if (r.maxOvers !== undefined && context.oversPerInnings > r.maxOvers) errors.push(`"${r.title}" is only for ${r.maxOvers} overs or fewer`);
  }
  const bowlingQuota = rules.find((r) => r.configOverrides.maxOversPerBowler !== undefined && r.configOverrides.maxOversPerBowler !== null)?.configOverrides.maxOversPerBowler ?? null;
  if (bowlingQuota !== null) {
    const bowlers = context.playersPerSide - 1; // keeper excluded
    if (bowlingQuota * bowlers < context.oversPerInnings) errors.push(`With ${context.playersPerSide} players and ${bowlingQuota} over(s) per bowler, only ${bowlingQuota * bowlers} overs can be bowled`);
  }
  if (context.playersPerSide < 2) errors.push("At least two players per side are required");
  if (ids.has("power_over") && context.oversPerInnings < 2) errors.push("A power over needs at least 2 overs");
  if (ids.has("retire_at_30") && context.oversPerInnings > 20) warnings.push("Retire-at-30 is designed for short formats");
  return { ok: errors.length === 0, errors, warnings };
}

/** Merge rule modifiers deterministically (later rules override scalar values; power overs merge). */
export function mergeModifiers(rules: readonly FormatRule[]): FormatModifiers {
  const out: FormatModifiers = {};
  for (const r of rules) {
    for (const [k, v] of Object.entries(r.modifiers) as [keyof FormatModifiers, unknown][]) {
      if (v === undefined) continue;
      if (k === "powerOvers") {
        const existing = (out.powerOvers ?? []) as number[];
        out.powerOvers = [...existing, ...(v as number[])];
      } else {
        (out as Record<string, unknown>)[k] = v;
      }
    }
  }
  return out;
}

export function mergeConfigOverrides(rules: readonly FormatRule[]): { ballsPerOver: number; maxOversPerBowler: number | null; freeHitOnNoBall: boolean; superOverOnTie: boolean } {
  const out = { ballsPerOver: 6, maxOversPerBowler: null as number | null, freeHitOnNoBall: true, superOverOnTie: false };
  for (const r of rules) {
    const o = r.configOverrides;
    if (o.ballsPerOver !== undefined) out.ballsPerOver = o.ballsPerOver;
    if (o.maxOversPerBowler !== undefined) out.maxOversPerBowler = o.maxOversPerBowler;
    if (o.freeHitOnNoBall !== undefined) out.freeHitOnNoBall = o.freeHitOnNoBall;
    if (o.superOverOnTie !== undefined) out.superOverOnTie = o.superOverOnTie;
  }
  return out;
}

/** Estimated duration: ~4 minutes per over per innings, +10 minutes changeover, adjusted by intensity and ball-per-over. */
export function estimateMinutes(oversPerInnings: number, ballsPerOver: number, intensity: FormatGeneratorInput["intensity"]): number {
  const perOver = (ballsPerOver / 6) * (intensity === "intense" ? 3.6 : intensity === "relaxed" ? 4.6 : 4.1);
  return Math.round(oversPerInnings * perOver * 2 + 10);
}

export function playersPerSideFor(totalPlayers: number): number {
  return Math.max(2, Math.floor(totalPlayers / 2));
}

export function deriveOvers(input: FormatGeneratorInput, ballsPerOver = 6): number {
  if (input.overs) return input.overs;
  const perOver = (ballsPerOver / 6) * (input.intensity === "intense" ? 3.6 : input.intensity === "relaxed" ? 4.6 : 4.1);
  const overs = Math.floor((input.timeMinutes - 10) / (2 * perOver));
  return Math.min(50, Math.max(2, overs));
}

const NAME_PREFIX = ["POWER", "BLITZ", "THUNDER", "SUPER", "TURBO", "ROCKET", "FLASH", "STORM", "MEGA", "RAPID", "LIGHTNING", "ULTRA"];
const NAME_NUMBER: Record<number, string> = { 4: "FOUR", 5: "FIVE", 6: "SIX", 7: "SEVEN", 8: "EIGHT", 9: "NINE", 10: "TEN", 12: "TWELVE", 15: "FIFTEEN", 20: "TWENTY" };
const NAME_SUFFIX = ["CRICKET", "CLASH", "BASH", "SHOWDOWN", "SMASH", "CHALLENGE"];

export function deterministicName(ruleIds: readonly string[], overs: number, rng: () => number): { name: string; tagline: string } {
  const ids = new Set(ruleIds);
  const number = NAME_NUMBER[overs] ?? String(overs);
  if (ids.has("fielding_points_result")) return { name: `FIELDING CHALLENGE ${number === String(overs) ? "" : number + " "}CRICKET`.replace(/\s+/g, " ").trim(), tagline: "Every catch, save and direct hit shows up on the scoreboard." };
  if (ids.has("power_over") || ids.has("double_power_over")) return { name: `POWER ${number} CRICKET`, tagline: "Nominate your power over and double your runs." };
  if (ids.has("no_dot_balls")) return { name: `NO DOTS ${number} ${pick(NAME_SUFFIX, rng) ?? "CRICKET"}`, tagline: "Every dot ball costs you — keep the scoreboard moving." };
  if (ids.has("last_man_stands")) return { name: `LAST MAN STANDS ${number}`, tagline: "No one is out until everyone is out." };
  if (ids.has("pairs_cricket")) return { name: `PAIRS ${number} CRICKET`, tagline: "Bat in pairs, lose five for a wicket, everybody plays." };
  const prefix = pick(NAME_PREFIX, rng) ?? "SMART";
  const suffix = pick(NAME_SUFFIX, rng) ?? "CRICKET";
  return { name: `${prefix} ${number} ${suffix}`, tagline: `${overs} overs a side with a twist.` };
}

export function explainRules(rules: readonly FormatRule[], ctx: { playersPerSide: number; oversPerInnings: number; ballsPerOver: number; maxOversPerBowler: number | null }): string[] {
  const lines = [`${ctx.oversPerInnings} overs per innings (${ctx.ballsPerOver}-ball overs), ${ctx.playersPerSide} players per side.`];
  if (ctx.maxOversPerBowler !== null) lines.push(`Maximum ${ctx.maxOversPerBowler} over${ctx.maxOversPerBowler === 1 ? "" : "s"} per bowler.`);
  for (const r of rules) {
    if (r.id === "std_overs" || r.configOverrides.maxOversPerBowler !== undefined) continue;
    lines.push(`${r.title}: ${r.description}`);
  }
  return lines;
}

/**
 * Generate a valid, playable format from the inputs. Deterministic for a given seed.
 * The AI layer (API) may later replace `name`/`tagline`/`description` with generated copy;
 * rules and scoring remain exactly as produced here.
 */
export function generateFormat(input: FormatGeneratorInput, seedOverride?: number): GeneratedFormat {
  const seed = seedOverride ?? input.seed ?? randomSeed();
  const rng = createRng(seed);
  const playersPerSide = playersPerSideFor(input.players);
  const level = VARIATION_RANK[input.variation];

  // 1. Structure: over length
  const structureCandidates = FORMAT_RULES.filter((r) => r.category === "structure" && r.configOverrides.ballsPerOver !== undefined && VARIATION_RANK[r.minVariation] <= level);
  const structure = level === 0 ? FORMAT_RULE_MAP.get("std_overs")! : rng() < 0.7 ? FORMAT_RULE_MAP.get("std_overs")! : (pick(structureCandidates, rng) ?? FORMAT_RULE_MAP.get("std_overs")!);
  const ballsPerOver = structure.configOverrides.ballsPerOver ?? 6;
  const oversPerInnings = deriveOvers(input, ballsPerOver);

  // 2. Bowling quota rule that fits the overs & players
  const bowlers = playersPerSide - 1;
  const quotaCandidates = FORMAT_RULES.filter((r) => r.category === "bowling" && r.configOverrides.maxOversPerBowler && VARIATION_RANK[r.minVariation] <= level && fits(r, playersPerSide, oversPerInnings) && r.configOverrides.maxOversPerBowler! * bowlers >= oversPerInnings);
  const quotaRule = pickPreferred(quotaCandidates, oversPerInnings, bowlers, rng);

  const chosen: FormatRule[] = [structure];
  if (quotaRule) chosen.push(quotaRule);

  // 3. Flavour rules by variation level
  const targetCount = level === 0 ? (rng() < 0.4 ? 1 : 0) : level === 1 ? 1 + Math.floor(rng() * 2) : 3 + Math.floor(rng() * 2);
  const pool = shuffle(
    FORMAT_RULES.filter((r) => !chosen.includes(r) && r.category !== "structure" && !(r.category === "bowling" && r.configOverrides.maxOversPerBowler) && VARIATION_RANK[r.minVariation] <= level && fits(r, playersPerSide, oversPerInnings, input)),
    rng,
  );
  for (const candidate of pool) {
    if (chosen.filter((c) => c !== structure && c !== quotaRule).length >= targetCount) break;
    const trial = [...chosen, candidate, ...candidate.requires.map((id) => FORMAT_RULE_MAP.get(id)!).filter((r) => r && !chosen.includes(r))];
    const v = validateRuleSet(trial.map((r) => r.id), { playersPerSide, oversPerInnings });
    if (v.ok) chosen.splice(0, chosen.length, ...dedupe(trial));
  }

  // Ensure validity (fallback to a plain format if something slipped through)
  let final = dedupe(chosen);
  let validation = validateRuleSet(final.map((r) => r.id), { playersPerSide, oversPerInnings });
  if (!validation.ok) {
    final = [FORMAT_RULE_MAP.get("std_overs")!];
    validation = validateRuleSet(["std_overs"], { playersPerSide, oversPerInnings });
  }

  const modifiers = resolvePowerOvers(mergeModifiers(final), oversPerInnings);
  const overrides = mergeConfigOverrides(final);
  const naming = deterministicName(final.map((r) => r.id), oversPerInnings, rng);
  const explanation = explainRules(final, { playersPerSide, oversPerInnings, ballsPerOver: overrides.ballsPerOver, maxOversPerBowler: overrides.maxOversPerBowler });

  return {
    name: naming.name,
    tagline: naming.tagline,
    description: `${naming.name} is a ${oversPerInnings}-over, ${playersPerSide}-a-side game for ${input.skillLevel} players on a ${input.groundType.replace(/_/g, " ")} ground. ${explanation.slice(1).join(" ")}`.trim(),
    explanation,
    playersPerSide,
    oversPerInnings,
    ballsPerOver: overrides.ballsPerOver,
    maxOversPerBowler: overrides.maxOversPerBowler,
    estimatedMinutes: estimateMinutes(oversPerInnings, overrides.ballsPerOver, input.intensity),
    ruleIds: final.map((r) => r.id),
    rules: final,
    modifiers,
    input: { ...input, seed },
    seed,
    aiGenerated: false,
  };
}

/** Power overs marked as 0 ("nominated") default to the final over; the UI can change them at match creation. */
export function resolvePowerOvers(modifiers: FormatModifiers, oversPerInnings: number, choices?: number[]): FormatModifiers {
  if (!modifiers.powerOvers || modifiers.powerOvers.length === 0) return modifiers;
  const resolved: number[] = [];
  modifiers.powerOvers.forEach((o, index) => {
    const choice = choices?.[index];
    if (choice && choice >= 1 && choice <= oversPerInnings) resolved.push(choice);
    else if (o >= 1 && o <= oversPerInnings) resolved.push(o);
    else resolved.push(Math.max(1, oversPerInnings - index));
  });
  return { ...modifiers, powerOvers: [...new Set(resolved)] };
}

function fits(r: FormatRule, playersPerSide: number, overs: number, input?: FormatGeneratorInput): boolean {
  if (r.minPlayersPerSide !== undefined && playersPerSide < r.minPlayersPerSide) return false;
  if (r.maxPlayersPerSide !== undefined && playersPerSide > r.maxPlayersPerSide) return false;
  if (r.minOvers !== undefined && overs < r.minOvers) return false;
  if (r.maxOvers !== undefined && overs > r.maxOvers) return false;
  if (input && r.skillLevels && !r.skillLevels.includes(input.skillLevel)) return false;
  if (input && r.groundTypes && !r.groundTypes.includes(input.groundType)) return false;
  return true;
}

function pickPreferred(candidates: FormatRule[], overs: number, bowlers: number, rng: () => number): FormatRule | undefined {
  if (candidates.length === 0) return undefined;
  // Prefer the tightest quota that still allows the overs to be bowled (so more players bowl).
  const sorted = [...candidates].sort((a, b) => (a.configOverrides.maxOversPerBowler ?? 99) - (b.configOverrides.maxOversPerBowler ?? 99));
  const tight = sorted.filter((r) => (r.configOverrides.maxOversPerBowler ?? 99) * bowlers >= overs);
  if (tight.length === 0) return undefined;
  return rng() < 0.75 ? tight[0] : (pick(tight, rng) ?? tight[0]);
}

function dedupe(rules: FormatRule[]): FormatRule[] {
  const seen = new Set<string>();
  const out: FormatRule[] = [];
  for (const r of rules) {
    if (!r || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/** Build a GeneratedFormat from explicit rule IDs (used for presets and user edits). */
export function buildFormatFromRules(args: { name: string; tagline?: string; ruleIds: string[]; playersPerSide: number; oversPerInnings: number; powerOverChoices?: number[]; input?: FormatGeneratorInput }): GeneratedFormat & { validation: RuleSetValidation } {
  const rules = args.ruleIds.map((id) => FORMAT_RULE_MAP.get(id)).filter((r): r is FormatRule => Boolean(r));
  const validation = validateRuleSet(args.ruleIds, { playersPerSide: args.playersPerSide, oversPerInnings: args.oversPerInnings });
  const overrides = mergeConfigOverrides(rules);
  const modifiers = resolvePowerOvers(mergeModifiers(rules), args.oversPerInnings, args.powerOverChoices);
  const explanation = explainRules(rules, { playersPerSide: args.playersPerSide, oversPerInnings: args.oversPerInnings, ballsPerOver: overrides.ballsPerOver, maxOversPerBowler: overrides.maxOversPerBowler });
  const input: FormatGeneratorInput = args.input ?? { players: args.playersPerSide * 2, timeMinutes: estimateMinutes(args.oversPerInnings, overrides.ballsPerOver, "balanced"), groundType: "turf", skillLevel: "club", overs: args.oversPerInnings, intensity: "balanced", variation: "light", seed: 0 };
  return {
    name: args.name,
    tagline: args.tagline ?? "",
    description: explanation.join(" "),
    explanation,
    playersPerSide: args.playersPerSide,
    oversPerInnings: args.oversPerInnings,
    ballsPerOver: overrides.ballsPerOver,
    maxOversPerBowler: overrides.maxOversPerBowler,
    estimatedMinutes: estimateMinutes(args.oversPerInnings, overrides.ballsPerOver, input.intensity),
    ruleIds: rules.map((r) => r.id),
    rules,
    modifiers,
    input,
    seed: input.seed ?? 0,
    aiGenerated: false,
    validation,
  };
}

/** Prompt text for the optional AI naming step — the AI only writes copy, never rules. */
export function buildNamingPrompt(format: GeneratedFormat): string {
  return [
    "You are naming a recreational cricket format. Return strict JSON: {\"name\": string (max 5 words, upper case), \"tagline\": string (max 90 chars), \"description\": string (max 90 words)}.",
    "Do not invent rules; describe only these facts:",
    ...format.explanation.map((l) => `- ${l}`),
    `Players per side: ${format.playersPerSide}. Estimated duration: ${format.estimatedMinutes} minutes.`,
  ].join("\n");
}
