import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, humanize } from "@/lib/utils";
import type { InningsScorecard } from "@/lib/types";

export function DeliveryChip({ value, className }: { value: string; className?: string }) {
  const v = value.toLowerCase();
  const tone = v === "w" ? "bg-live text-white" : v.includes("4") && !v.includes("wd") && !v.includes("nb") ? "bg-sky-500/80 text-white" : v.includes("6") ? "bg-primary text-primary-foreground" : v.includes("wd") || v.includes("nb") ? "bg-amber-500/70 text-black" : v === "0" || v === "•" ? "bg-muted text-muted-foreground" : "bg-secondary text-foreground";
  return <span className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-[11px] font-bold tabular", tone, className)}>{value}</span>;
}

export function RecentDeliveries({ deliveries, className }: { deliveries: string[]; className?: string }) {
  if (!deliveries.length) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {deliveries.map((d, i) => (
        <DeliveryChip key={`${i}-${d}`} value={d} />
      ))}
    </div>
  );
}

export function InningsHeader({ innings, teamName }: { innings: InningsScorecard; teamName: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {innings.isSuperOver ? "Super Over" : `Innings ${innings.inningsNumber}`}
          {innings.status === "in_progress" ? <Badge variant="live" className="ml-2">In progress</Badge> : innings.endReason ? <span className="ml-2 normal-case tracking-normal">· {humanize(innings.endReason)}</span> : null}
        </div>
        <div className="text-lg font-bold">{teamName}</div>
      </div>
      <div className="text-right">
        <div className="text-3xl font-black tabular tracking-tight">
          {innings.runs}/{innings.wickets}
        </div>
        <div className="text-xs text-muted-foreground">
          {innings.overs} ov · RR {innings.runRate ?? "—"}
          {innings.target ? ` · Target ${innings.target}${innings.targetMethod && innings.targetMethod !== "standard" ? ` (${humanize(innings.targetMethod)})` : ""}` : ""}
        </div>
      </div>
    </div>
  );
}

export function BattingTable({ innings, names }: { innings: InningsScorecard; names?: (id: string) => string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[40%]">Batter</TableHead>
          <TableHead className="text-right">R</TableHead>
          <TableHead className="text-right">B</TableHead>
          <TableHead className="text-right">4s</TableHead>
          <TableHead className="text-right">6s</TableHead>
          <TableHead className="text-right">SR</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {innings.batting.map((b) => (
          <TableRow key={b.playerId} className={b.isAtCrease ? "bg-primary/5" : ""}>
            <TableCell className="whitespace-normal">
              <div className="font-medium">
                {b.name}
                {b.isOnStrike ? <span className="ml-1 text-primary">*</span> : null}
              </div>
              <div className="text-xs text-muted-foreground">{b.status === "not_out" ? (b.isAtCrease ? "batting" : "not out") : b.dismissalText ?? humanize(b.status)}</div>
            </TableCell>
            <TableCell className="text-right font-semibold tabular">{b.runs}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.balls}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.fours}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.sixes}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.strikeRate ?? "—"}</TableCell>
          </TableRow>
        ))}
        <TableRow className="bg-muted/20">
          <TableCell className="whitespace-normal text-muted-foreground">
            Extras <span className="text-xs">(b {innings.extras.byes}, lb {innings.extras.legByes}, w {innings.extras.wides}, nb {innings.extras.noBalls}{innings.extras.penalties ? `, pen ${innings.extras.penalties}` : ""})</span>
          </TableCell>
          <TableCell className="text-right font-semibold tabular">{innings.extras.total}</TableCell>
          <TableCell colSpan={4} />
        </TableRow>
        <TableRow className="bg-muted/30 font-semibold">
          <TableCell>Total</TableCell>
          <TableCell className="text-right tabular">
            {innings.runs}/{innings.wickets}
          </TableCell>
          <TableCell colSpan={4} className="text-right text-xs text-muted-foreground">
            {innings.overs} overs · RR {innings.runRate ?? "—"}
          </TableCell>
        </TableRow>
      </TableBody>
      {innings.didNotBat.length ? (
        <tfoot>
          <tr>
            <td colSpan={6} className="px-3 py-2 text-xs text-muted-foreground whitespace-normal">
              Did not bat: {innings.didNotBat.map((p) => (names ? names(p.playerId) : p.name)).join(", ")}
            </td>
          </tr>
        </tfoot>
      ) : null}
    </Table>
  );
}

export function BowlingTable({ innings }: { innings: InningsScorecard }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[40%]">Bowler</TableHead>
          <TableHead className="text-right">O</TableHead>
          <TableHead className="text-right">M</TableHead>
          <TableHead className="text-right">R</TableHead>
          <TableHead className="text-right">W</TableHead>
          <TableHead className="text-right">Econ</TableHead>
          <TableHead className="text-right">Dots</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {innings.bowling.map((b) => (
          <TableRow key={b.playerId} className={b.isBowling ? "bg-primary/5" : ""}>
            <TableCell className="font-medium whitespace-normal">
              {b.name}
              {b.isBowling ? <span className="ml-1 text-primary">*</span> : null}
              {b.wides || b.noBalls ? <div className="text-xs text-muted-foreground">{[b.wides ? `${b.wides} wd` : null, b.noBalls ? `${b.noBalls} nb` : null].filter(Boolean).join(", ")}</div> : null}
            </TableCell>
            <TableCell className="text-right tabular">{b.overs}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.maidens}</TableCell>
            <TableCell className="text-right tabular">{b.runs}</TableCell>
            <TableCell className="text-right font-semibold tabular">{b.wickets}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.economy ?? "—"}</TableCell>
            <TableCell className="text-right tabular text-muted-foreground">{b.dots}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function FallOfWickets({ innings }: { innings: InningsScorecard }) {
  if (!innings.fallOfWickets.length) return null;
  return (
    <div className="text-xs text-muted-foreground leading-relaxed">
      <span className="font-semibold text-foreground">Fall of wickets: </span>
      {innings.fallOfWickets.map((f) => `${f.wicketNumber}-${f.score} (${f.name}, ${f.overs} ov)`).join(", ")}
    </div>
  );
}

export function Partnerships({ innings }: { innings: InningsScorecard }) {
  if (!innings.partnerships.length && !innings.currentPartnership) return null;
  const max = Math.max(1, ...innings.partnerships.map((p) => p.runs), innings.currentPartnership?.runs ?? 0);
  return (
    <div className="flex flex-col gap-1.5">
      {innings.partnerships.map((p) => (
        <div key={p.wicket} className="grid grid-cols-[2.5rem_1fr_4rem] items-center gap-2 text-xs">
          <span className="text-muted-foreground">{p.wicket}</span>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary/70" style={{ width: `${(p.runs / max) * 100}%` }} />
          </div>
          <span className="text-right tabular">
            {p.runs} ({p.balls})
          </span>
        </div>
      ))}
      {innings.currentPartnership ? (
        <div className="grid grid-cols-[2.5rem_1fr_4rem] items-center gap-2 text-xs">
          <span className="text-primary">now</span>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${(innings.currentPartnership.runs / max) * 100}%` }} />
          </div>
          <span className="text-right tabular">
            {innings.currentPartnership.runs} ({innings.currentPartnership.balls})
          </span>
        </div>
      ) : null}
    </div>
  );
}
