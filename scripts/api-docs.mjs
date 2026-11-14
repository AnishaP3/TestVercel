// Regenerates docs/API_DOCUMENTATION.md endpoint tables from an OpenAPI document.
// Usage: pnpm --filter @smart-cricket/api openapi > /tmp/openapi.json && node scripts/api-docs.mjs /tmp/openapi.json
import { readFileSync, writeFileSync } from "node:fs";

const [, , file = "/tmp/openapi.json"] = process.argv;
const doc = JSON.parse(readFileSync(file, "utf8"));
const target = new URL("../docs/API_DOCUMENTATION.md", import.meta.url);
const existing = readFileSync(target, "utf8");
const head = existing.slice(0, existing.indexOf("## Endpoints by module"));

const tags = new Map();
let ops = 0;
for (const [path, methods] of Object.entries(doc.paths)) {
  for (const [method, op] of Object.entries(methods)) {
    if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
    ops += 1;
    const desc = (op.description ?? "").trim();
    let access;
    if (Array.isArray(op.security) && op.security.length === 0) access = "public";
    else if (/^authentication optional/i.test(desc)) access = "optional";
    else {
      const roles = /\(roles: ([^)]+)\)/.exec(desc);
      access = `bearer${roles ? ` — ${roles[1].trim()}` : ""}`;
    }
    const note = desc
      .replace(/^(Requires authentication( \(roles: [^)]+\))?\.|Public\.|Authentication optional; richer data when signed in\.)\s*/, "")
      .replaceAll("|", "\\|")
      .slice(0, 160);
    for (const tag of op.tags ?? ["Other"]) {
      if (!tags.has(tag)) tags.set(tag, []);
      tags.get(tag).push({ method: method.toUpperCase(), path, summary: (op.summary ?? "").replaceAll("|", "\\|"), access, note });
    }
  }
}

const order = ["System", "Auth", "Auth (local provider)", "Locations", "Media", "Players", "Teams", "Matches", "Scoring", "DLS", "Statistics", "Tournaments", "Formats", "Discovery", "Venues", "Analysis", "Sponsorship", "Community", "Safety", "Marketplace", "Organisations", "Officials", "Recruitment", "Payments", "Notifications", "Dashboard", "Realtime", "Verification", "Disputes", "Admin", "AI"];
const ordered = [...order.filter((t) => tags.has(t)), ...[...tags.keys()].filter((t) => !order.includes(t))];

const lines = ["## Endpoints by module", ""];
for (const tag of ordered) {
  const rows = tags.get(tag).sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  lines.push(`\n### ${tag} (${rows.length})\n`, "| Method | Path | Summary | Access | Notes |", "|---|---|---|---|---|");
  for (const r of rows) lines.push(`| \`${r.method}\` | \`${r.path}\` | ${r.summary} | ${r.access} | ${r.note} |`);
}
const summary = head.replace(/\((\d+) paths, (\d+) operations;/, `(${Object.keys(doc.paths).length} paths, ${ops} operations;`);
writeFileSync(target, `${summary}${lines.join("\n")}\n`);
console.log(`wrote ${decodeURIComponent(target.pathname)}: ${Object.keys(doc.paths).length} paths, ${ops} operations, ${tags.size} tags`);
