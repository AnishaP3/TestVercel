import { DISMISSAL_LABELS } from "@smart-cricket/types";
import { formatOvers } from "./overs";
import type { NameResolver } from "./scorecard";
import type { DeliveryView, InningsState, MatchState } from "./state";

export interface CommentaryLine {
  sequence: number;
  inningsNumber: number | null;
  label: string;
  text: string;
  kind: "delivery" | "wicket" | "boundary" | "incident" | "milestone";
}

/** Deterministic ball-by-ball commentary generated from recorded facts only. */
export function deliveryCommentary(d: DeliveryView, inn: InningsState, resolve: NameResolver, teamName: (id: string) => string): CommentaryLine {
  const bowler = resolve(d.bowlerId);
  const striker = resolve(d.strikerId);
  const score = `${teamName(inn.battingTeamId)} ${d.scoreAfter.runs}/${d.scoreAfter.wickets}`;
  let text: string;
  let kind: CommentaryLine["kind"] = "delivery";
  if (d.wicket) {
    kind = "wicket";
    const out = resolve(d.wicket.batterOutId);
    const how = DISMISSAL_LABELS[d.wicket.type].toLowerCase();
    const fielders = d.wicket.fielderIds.map(resolve).join(" / ");
    text = `OUT! ${out} ${how}${fielders ? ` (${fielders})` : ""}${d.batRuns > 0 ? `, ${d.batRuns} run${d.batRuns === 1 ? "" : "s"} completed` : ""}. ${score}.`;
  } else if (d.isSix) {
    kind = "boundary";
    text = `SIX! ${striker} launches ${bowler} over the rope${d.isPowerOver ? " — power over, runs doubled" : ""}. ${score}.`;
  } else if (d.isFour) {
    kind = "boundary";
    text = d.extraType === "wide" ? `Wide and four byes — ${bowler} strays down the leg side. ${score}.` : d.extraType === "bye" || d.extraType === "leg_bye" ? `Four ${d.extraType === "bye" ? "byes" : "leg byes"}. ${score}.` : `FOUR! ${striker} finds the boundary off ${bowler}${d.isPowerOver ? " — power over, runs doubled" : ""}. ${score}.`;
  } else if (d.extraType === "wide") {
    text = `${bowler} to ${striker}, wide${d.extraRuns > 0 ? ` plus ${d.extraRuns} run${d.extraRuns === 1 ? "" : "s"}` : ""}. ${score}.`;
  } else if (d.extraType === "no_ball") {
    text = `${bowler} to ${striker}, NO BALL${d.batRuns > 0 ? ` and ${d.batRuns} off the bat` : ""}${d.extraRuns > 0 ? ` plus ${d.extraRuns} run${d.extraRuns === 1 ? "" : "s"}` : ""}. Free hit coming up. ${score}.`;
  } else if (d.extraType === "bye" || d.extraType === "leg_bye") {
    text = `${bowler} to ${striker}, ${d.extraRuns} ${d.extraType === "bye" ? "bye" : "leg bye"}${d.extraRuns === 1 ? "" : "s"}. ${score}.`;
  } else if (d.batRuns === 0) {
    text = `${bowler} to ${striker}, no run${d.isFreeHit ? " (free hit)" : ""}. ${score}.`;
  } else {
    text = `${bowler} to ${striker}, ${d.batRuns} run${d.batRuns === 1 ? "" : "s"}${d.isFreeHit ? " (free hit)" : ""}${d.isPowerOver ? " — doubled in the power over" : ""}. ${score}.`;
  }
  return { sequence: d.sequence, inningsNumber: d.inningsNumber, label: d.label, text, kind };
}

export function buildCommentary(state: MatchState, resolve: NameResolver, teamName: (id: string) => string, limit?: number): CommentaryLine[] {
  const lines: CommentaryLine[] = [];
  for (const inn of state.innings) {
    for (const d of inn.deliveries) {
      lines.push(deliveryCommentary(d, inn, resolve, teamName));
      // Milestones
      const b = inn.batters[d.strikerId];
      if (b && !d.wicket) {
        const before = b.runs - d.batRuns;
        if (before < 50 && b.runs >= 50 && b.runs < 100) lines.push({ sequence: d.sequence, inningsNumber: inn.inningsNumber, label: d.label, text: `FIFTY for ${resolve(d.strikerId)} off ${b.balls} balls.`, kind: "milestone" });
        if (before < 100 && b.runs >= 100) lines.push({ sequence: d.sequence, inningsNumber: inn.inningsNumber, label: d.label, text: `CENTURY! ${resolve(d.strikerId)} reaches three figures off ${b.balls} balls.`, kind: "milestone" });
      }
    }
    for (const o of inn.overs) {
      const last = o.deliveries[o.deliveries.length - 1];
      if (last) lines.push({ sequence: last.sequence + 0.5, inningsNumber: inn.inningsNumber, label: `End of over ${o.overNumber + 1}`, text: `End of over ${o.overNumber + 1} (${o.runs} run${o.runs === 1 ? "" : "s"}${o.wickets ? `, ${o.wickets} wicket${o.wickets === 1 ? "" : "s"}` : ""}${o.isMaiden ? ", maiden" : ""}) — ${teamName(inn.battingTeamId)} ${last.scoreAfter.runs}/${last.scoreAfter.wickets} after ${formatOvers(last.scoreAfter.balls, state.config.ballsPerOver)} overs. ${resolve(o.bowlerId)} ${inn.bowlers[o.bowlerId] ? `${inn.bowlers[o.bowlerId]!.wickets}-${inn.bowlers[o.bowlerId]!.runsConceded}` : ""}.`, kind: "incident" });
    }
  }
  for (const i of state.incidents) lines.push({ sequence: i.sequence + 0.25, inningsNumber: i.inningsNumber, label: "", text: i.description, kind: "incident" });
  lines.sort((a, b) => b.sequence - a.sequence);
  return limit ? lines.slice(0, limit) : lines;
}
