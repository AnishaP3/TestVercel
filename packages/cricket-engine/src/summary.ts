import { formatOvers } from "./overs";
import type { MatchAwards } from "./performance";
import type { NameResolver } from "./scorecard";
import type { MatchState } from "./state";
import type { PlayerMatchPerformance } from "./stats";

export interface SummaryFacts {
  headline: string;
  paragraphs: string[];
  keyPerformers: string[];
  /** Structured facts handed to the optional AI writer — it may only rephrase these. */
  facts: Record<string, unknown>;
}

/** Deterministic written match summary built strictly from recorded match facts (PDF p. 27). */
export function buildMatchSummary(state: MatchState, resolve: NameResolver, teamName: (id: string) => string, perfs: readonly PlayerMatchPerformance[] = [], awards: MatchAwards | null = null): SummaryFacts {
  const cfg = state.config;
  const bpo = cfg.ballsPerOver;
  const main = state.innings.filter((i) => !i.isSuperOver);
  const paragraphs: string[] = [];
  const keyPerformers: string[] = [];

  const inningsLine = (inn: (typeof main)[number]) => `${teamName(inn.battingTeamId)} ${inn.runs}/${inn.wickets}${inn.endReason === "all_out" ? " all out" : ""} (${formatOvers(inn.legalBalls, bpo)} ov${inn.declared ? ", declared" : ""})`;

  let headline: string;
  if (state.result?.type === "win" && state.result.winnerTeamId) headline = `${teamName(state.result.winnerTeamId)} ${state.result.description}`;
  else if (state.result) headline = state.result.description;
  else if (state.status === "live" || state.status === "innings_break" || state.status === "interrupted") headline = main.map(inningsLine).join(" · ");
  else headline = "Match not started";

  if (state.toss) paragraphs.push(`${teamName(state.toss.wonByTeamId)} won the toss and chose to ${state.toss.decision}.`);

  for (const inn of main) {
    const top = inn.battingOrder.map((id) => inn.batters[id]!).sort((a, b) => b.runs - a.runs).slice(0, 2);
    const bowl = inn.bowlingOrder.map((id) => inn.bowlers[id]!).sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded).slice(0, 2);
    const parts = [inningsLine(inn) + "."];
    if (top.length) parts.push(`Top scorers: ${top.map((b) => `${resolve(b.playerId)} ${b.runs}${b.status === "not_out" ? "*" : ""} (${b.balls})`).join(", ")}.`);
    if (bowl.length) parts.push(`Best bowling: ${bowl.map((b) => `${resolve(b.playerId)} ${b.wickets}/${b.runsConceded} (${formatOvers(b.balls, bpo)})`).join(", ")}.`);
    if (inn.extras.total > 0) parts.push(`Extras ${inn.extras.total}.`);
    if (inn.interruptions.length) parts.push(`${inn.interruptions.length} interruption${inn.interruptions.length === 1 ? "" : "s"}${inn.targetMethod && inn.targetMethod !== "standard" ? `; revised target ${inn.target} (${inn.targetMethod.replace(/_/g, " ")})` : ""}.`);
    paragraphs.push(parts.join(" "));
  }

  if (state.innings.some((i) => i.isSuperOver)) {
    const so = state.innings.filter((i) => i.isSuperOver);
    paragraphs.push(`Super Over: ${so.map((i) => `${teamName(i.battingTeamId)} ${i.runs}/${i.wickets}`).join(" · ")}.`);
  }

  if (awards) {
    const name = (id: string | null) => (id ? resolve(id) : null);
    const bits = [
      awards.smartImpactPlayer ? `Smart Impact Player: ${name(awards.smartImpactPlayer)}` : null,
      awards.bestBatter ? `Best batter: ${name(awards.bestBatter)}` : null,
      awards.bestBowler ? `Best bowler: ${name(awards.bestBowler)}` : null,
      awards.bestFielder ? `Best fielder: ${name(awards.bestFielder)}` : null,
      awards.bestAllRounder ? `Best all-rounder: ${name(awards.bestAllRounder)}` : null,
    ].filter((x): x is string => Boolean(x));
    if (bits.length) paragraphs.push(bits.join(" · ") + ".");
    keyPerformers.push(...bits);
  }
  const topPoints = [...perfs].sort((a, b) => b.totalPoints - a.totalPoints).slice(0, 3);
  if (topPoints.length) paragraphs.push(`Performance points: ${topPoints.map((p) => `${resolve(p.playerId)} ${p.totalPoints}`).join(", ")}.`);

  return {
    headline,
    paragraphs,
    keyPerformers,
    facts: {
      status: state.status,
      result: state.result,
      toss: state.toss,
      innings: main.map((inn) => ({
        team: teamName(inn.battingTeamId),
        runs: inn.runs,
        wickets: inn.wickets,
        overs: formatOvers(inn.legalBalls, bpo),
        extras: inn.extras,
        topBatters: inn.battingOrder.map((id) => ({ name: resolve(id), runs: inn.batters[id]!.runs, balls: inn.batters[id]!.balls })).sort((a, b) => b.runs - a.runs).slice(0, 3),
        topBowlers: inn.bowlingOrder.map((id) => ({ name: resolve(id), wickets: inn.bowlers[id]!.wickets, runs: inn.bowlers[id]!.runsConceded, overs: formatOvers(inn.bowlers[id]!.balls, bpo) })).sort((a, b) => b.wickets - a.wickets).slice(0, 3),
        fallOfWickets: inn.fallOfWickets.map((f) => `${f.wicketNumber}-${f.score} (${resolve(f.batterId)}, ${formatOvers(f.balls, bpo)})`),
      })),
      awards: awards ? Object.fromEntries(Object.entries(awards).map(([k, v]) => [k, v ? resolve(v as string) : null])) : null,
    },
  };
}

/** Prompt for the optional AI rewrite: the model may only rephrase supplied facts. */
export function buildSummaryPrompt(summary: SummaryFacts): string {
  return [
    "Write a concise, neutral cricket match report (120–180 words) using ONLY the facts in the JSON below.",
    "Do not add players, scores, events or opinions that are not present. Return plain text.",
    JSON.stringify(summary.facts),
  ].join("\n");
}
