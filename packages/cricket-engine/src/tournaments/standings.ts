import type { StandingRow, StandingsRules } from "@smart-cricket/types";
import { addTotals, computeNrr, type NrrTotals } from "../nrr";

/** A completed match result as persisted for standings (derived from engine state on finalization). */
export interface StandingsMatchResult {
  matchId: string;
  groupKey: string | null;
  teamAId: string;
  teamBId: string;
  resultType: "win" | "tie" | "no_result" | "abandoned" | "draw";
  winnerTeamId: string | null;
  /** NRR contributions keyed by team (absent for no-result matches). */
  nrr: Record<string, Omit<NrrTotals, never>> | null;
  /** Fielding points per team (optional). */
  fieldingPoints?: Record<string, number>;
  /** Run rates used for bonus point decisions. */
  runRates?: Record<string, number>;
  completedAt: string;
}

export interface StandingsTeam {
  teamId: string;
  teamName: string;
  groupKey: string | null;
}

export const DEFAULT_STANDINGS_RULES: StandingsRules = {
  pointsForWin: 2,
  pointsForTie: 1,
  pointsForNoResult: 1,
  pointsForLoss: 0,
  bonusPointEnabled: false,
  bonusPointRunRateRatio: 1.25,
  tieBreakers: ["nrr", "wins", "head_to_head"],
  fieldingPointsAffectAwards: false,
};

export function computeStandings(teams: readonly StandingsTeam[], results: readonly StandingsMatchResult[], rules: StandingsRules = DEFAULT_STANDINGS_RULES, ballsPerOver = 6): StandingRow[] {
  const rows = new Map<string, StandingRow & { totals: NrrTotals; h2h: Map<string, number> }>();
  for (const t of teams) {
    rows.set(t.teamId, {
      teamId: t.teamId,
      teamName: t.teamName,
      groupKey: t.groupKey,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      noResult: 0,
      points: 0,
      bonusPoints: 0,
      runsFor: 0,
      ballsFaced: 0,
      runsAgainst: 0,
      ballsBowled: 0,
      nrr: null,
      fieldingPoints: 0,
      rank: 0,
      form: [],
      totals: { runsFor: 0, ballsFaced: 0, runsAgainst: 0, ballsBowled: 0 },
      h2h: new Map(),
    });
  }
  const sorted = [...results].sort((a, b) => (a.completedAt < b.completedAt ? -1 : 1));
  for (const r of sorted) {
    const a = rows.get(r.teamAId);
    const b = rows.get(r.teamBId);
    if (!a || !b) continue;
    a.played += 1;
    b.played += 1;
    if (r.resultType === "win" && r.winnerTeamId) {
      const winner = r.winnerTeamId === r.teamAId ? a : b;
      const loser = winner === a ? b : a;
      winner.won += 1;
      winner.points += rules.pointsForWin;
      winner.form.push("W");
      loser.lost += 1;
      loser.points += rules.pointsForLoss;
      loser.form.push("L");
      winner.h2h.set(loser.teamId, (winner.h2h.get(loser.teamId) ?? 0) + 1);
      if (rules.bonusPointEnabled && r.runRates) {
        const wr = r.runRates[winner.teamId];
        const lr = r.runRates[loser.teamId];
        if (wr !== undefined && lr !== undefined && lr > 0 && wr / lr >= rules.bonusPointRunRateRatio) {
          winner.bonusPoints += 1;
          winner.points += 1;
        }
      }
    } else if (r.resultType === "tie") {
      a.tied += 1;
      b.tied += 1;
      a.points += rules.pointsForTie;
      b.points += rules.pointsForTie;
      a.form.push("T");
      b.form.push("T");
    } else {
      a.noResult += 1;
      b.noResult += 1;
      a.points += rules.pointsForNoResult;
      b.points += rules.pointsForNoResult;
      a.form.push("N");
      b.form.push("N");
    }
    if (r.nrr) {
      for (const [teamId, contribution] of Object.entries(r.nrr)) {
        const row = rows.get(teamId);
        if (row) row.totals = addTotals(row.totals, contribution);
      }
    }
    if (r.fieldingPoints) {
      for (const [teamId, fp] of Object.entries(r.fieldingPoints)) {
        const row = rows.get(teamId);
        if (row) row.fieldingPoints += fp;
      }
    }
  }
  const out: StandingRow[] = [];
  for (const row of rows.values()) {
    row.runsFor = row.totals.runsFor;
    row.ballsFaced = row.totals.ballsFaced;
    row.runsAgainst = row.totals.runsAgainst;
    row.ballsBowled = row.totals.ballsBowled;
    row.nrr = computeNrr(row.totals, ballsPerOver);
    row.form = row.form.slice(-5);
    out.push(row);
  }

  const compare = (x: StandingRow & { h2h?: Map<string, number> }, y: StandingRow & { h2h?: Map<string, number> }): number => {
    if (y.points !== x.points) return y.points - x.points;
    for (const tb of rules.tieBreakers) {
      switch (tb) {
        case "nrr": {
          const d = (y.nrr ?? -Infinity) - (x.nrr ?? -Infinity);
          if (d !== 0) return d;
          break;
        }
        case "wins":
          if (y.won !== x.won) return y.won - x.won;
          break;
        case "head_to_head": {
          const xw = x.h2h?.get(y.teamId) ?? 0;
          const yw = y.h2h?.get(x.teamId) ?? 0;
          if (xw !== yw) return yw - xw;
          break;
        }
        case "runs_scored":
          if (y.runsFor !== x.runsFor) return y.runsFor - x.runsFor;
          break;
        case "wickets_taken":
          break; // requires wickets data; not tracked in standings rows
        case "fielding_points":
          if (y.fieldingPoints !== x.fieldingPoints) return y.fieldingPoints - x.fieldingPoints;
          break;
        case "coin_toss":
          break;
      }
    }
    return x.teamName.localeCompare(y.teamName);
  };

  const byGroup = new Map<string | null, (StandingRow & { h2h?: Map<string, number> })[]>();
  for (const row of out) {
    const list = byGroup.get(row.groupKey) ?? [];
    list.push(row as StandingRow & { h2h?: Map<string, number> });
    byGroup.set(row.groupKey, list);
  }
  const result: StandingRow[] = [];
  for (const list of byGroup.values()) {
    list.sort(compare);
    list.forEach((row, i) => {
      row.rank = i + 1;
      const { h2h: _h2h, totals: _t, ...clean } = row as StandingRow & { h2h?: Map<string, number>; totals?: NrrTotals };
      result.push(clean);
    });
  }
  return result;
}
