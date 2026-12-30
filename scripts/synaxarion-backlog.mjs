#!/usr/bin/env node
// Builds docs/synaxarion-backlog.csv (+ .md): every commemoration on the daily
// calendar of synaxarion.gr, compared with the saints already in public/data/.
// The comparison is the one scripts/saint-gr-backlog.mjs uses.
//
//   npm run backlog:synaxarion              # crawl what isn't cached yet, then build
//   npm run backlog:synaxarion -- --offline     # rebuild from the cache only
//
// Downloaded pages are cached in .cache/synaxarion/ (git-ignored). Delete that
// folder for a fresh crawl: the day pages show one year's movable feasts.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MONTHS_EN, STATUSES, category, compare, countBy, crawl, csvField, decodeEntities,
    feastLabel, getOrthodoxPascha, loadHagioi, mayBeMovable, norm, pad } from "./saint-gr-backlog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.synaxarion.gr";
const CACHE = path.join(ROOT, ".cache/synaxarion");
const DAYS_DIR = path.join(CACHE, "days");
const SAINTS_DIR = path.join(CACHE, "saints");
const OUT_DIR = path.join(ROOT, "docs");
const MAP_PATH = path.join(OUT_DIR, "synaxarion-map.json");

const dayFile = (m, d) => path.join(DAYS_DIR, `${pad(m)}-${pad(d)}.html`);
const saintFile = (id) => path.join(SAINTS_DIR, `${id}.html`);
const saintUrl = (id) => `${SITE}/gr/sid/${id}/sxsaintinfo.aspx`;
const plain = (html) => decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// id -> { name, dates: [[month, day], ...] } from the day pages.
function parseDayPages() {
    const entries = new Map();
    let crawled = 0;
    for (let m = 1; m <= 12; m++) {
        for (let d = 1; d <= 31; d++) {
            const file = dayFile(m, d);
            if (!existsSync(file)) continue;
            crawled = Math.max(crawled, statSync(file).mtimeMs);
            // One chunk per saint, each starting at its image.
            for (const chunk of readFileSync(file, "utf8").split("imgSaintImage").slice(1)) {
                const name = chunk.match(/<h4>([\s\S]*?)<\/h4>/);
                const id = chunk.match(/\/gr\/sid\/(\d+)\/sxsaintinfo\.aspx/);
                if (!name || !id) continue;
                if (!entries.has(Number(id[1]))) entries.set(Number(id[1]), { name: plain(name[1]), dates: [] });
                entries.get(Number(id[1])).dates.push([m, d]);
            }
        }
    }
    if (!entries.size) throw new Error(`No day pages in ${DAYS_DIR}`);
    return { entries, crawled: new Date(crawled) };
}

// The year whose movable feasts the day pages show: the one in which Pascha falls
// on the day that lists it.
function calendarYear(entries, crawled) {
    const pascha = [...entries.values()].find((e) => norm(e.name).trim() === "αγιον πασχα");
    const y = crawled.getUTCFullYear();
    for (const year of pascha ? [y, y + 1, y - 1] : []) {
        const date = getOrthodoxPascha(year);
        if (pascha.dates.some(([m, d]) => date.getUTCMonth() === m - 1 && date.getUTCDate() === d)) return year;
    }
    throw new Error("Couldn't read the calendar year from the day pages (no ΑΓΙΟΝ ΠΑΣΧΑ entry)");
}

// A movable feast's own page leaves "Ημ. Εορτής" (feast day) empty. It doesn't
// say what the date depends on, so within the Triodion-Pentecost season it is
// taken to be Pascha-relative and outside it left as "movable".
function movable(id, [m, d], year) {
    if (!existsSync(saintFile(id))) return [null, null];
    const text = plain(readFileSync(saintFile(id), "utf8"));
    if (!/Ημ\. Εορτής:\s*Ημ\. Γέννησης:/.test(text)) return [null, null];
    const offset = Math.round((Date.UTC(year, m - 1, d) - getOrthodoxPascha(year)) / 86400000);
    if (offset >= -70 && offset <= 70) return [offset, null];
    const weekday = new Date(Date.UTC(year, m - 1, d)).toLocaleDateString("en", { weekday: "long", timeZone: "UTC" });
    return [null, `${weekday} (${MONTHS_EN[m - 1].slice(0, 3)} ${d} in ${year})`];
}

function writeOutput(rows, year, crawled) {
    const lines = [["synaxarion_id", "name_el", "feast", "pascha_offset", "category", "status", "hagioi_candidates", "url"],
        ...rows.map((r) => [r.id, r.name, feastLabel(r), r.offset ?? "", r.category, r.status, r.match.join(" "), saintUrl(r.id)])];
    writeFileSync(path.join(OUT_DIR, "synaxarion-backlog.csv"),
        lines.map((l) => l.map(csvField).join(",")).join("\n") + "\n");

    const status = new Map(countBy(rows, "status"));
    writeFileSync(path.join(OUT_DIR, "synaxarion-backlog.md"), `# Saint backlog from synaxarion.gr

\`synaxarion-backlog.csv\` lists every commemoration on the daily calendar of
[synaxarion.gr](${SITE}/gr/sxcalendar.aspx) (Μέγας Συναξαριστής), crawled on
${crawled.toISOString().slice(0, 10)}. It is a backlog of candidates for \`public/data/saints.json\`, not data
to import: don't copy synaxarion.gr's texts or images.

To refresh it, run \`npm run backlog:synaxarion\`.

Columns, statuses and categories are the same as in [saint-gr-backlog.md](saint-gr-backlog.md),
with \`synaxarion_id\` for the id. Differences:

- Links checked by hand go in \`synaxarion-map.json\` (same format as \`saint-gr-map.json\`).
  An entry that isn't there only has a heuristic status, even if the saint was added from saint.gr.
- Movable feasts are the entries whose own page gives no feast day. The page doesn't say what
  the date depends on: within 70 days of Pascha ${year} it is read as \`Pascha+N\`, otherwise as
  \`movable: <weekday> (<date> in ${year})\`. Check the rule before using either.
- The 2026 crawl found no movable feast outside that season, and Sunday feasts tied to a fixed date
  (e.g. the Sunday of the Forefathers) may be missing from the list.
- There is no February 29 page for ${year}, so saints of that day are only listed if the site
  shows them under another date.

## Triage

The first crawl's \`new\` entries were triaged on 2026-12-30: by name against hagioi and against
same-day saint.gr entries (reusing \`saint-gr-map.json\`). No second source was consulted.
The \`new\` ones left are undecided, nearly all icons of the Theotokos. The \`same name, other date\`
and \`same date+name\` entries have not been triaged.

\`synaxarion-candidates.csv\` is a one-off list from that triage: saints found neither in hagioi nor
on the same day on saint.gr. Expect some to be a known saint under another spelling or date, so
check with \`npm run find-saint\` before adding one.

## Counts

| Status | Entries |
|---|---|
${STATUSES.map((s) => `| ${s} | ${status.get(s) ?? 0} |`).join("\n")}
| **total** | **${rows.length}** |

| Category | Entries |
|---|---|
${countBy(rows, "category").map(([c, n]) => `| ${c} | ${n} |`).join("\n")}
`);
}

mkdirSync(DAYS_DIR, { recursive: true });
mkdirSync(SAINTS_DIR, { recursive: true });

const dayJobs = [];
for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= new Date(Date.UTC(2000, m, 0)).getUTCDate(); d++) {
        dayJobs.push([`${SITE}/gr/m/${m}/d/${d}/sxsaintlist.aspx`, dayFile(m, d)]);
    }
}
await crawl("Day pages", dayJobs);

const { entries, crawled } = parseDayPages();
const year = calendarYear(entries, crawled);
await crawl("Saint pages (possible movable feasts)", [...entries]
    .filter(([, e]) => e.dates.some((date) => mayBeMovable(year, date)))
    .map(([id]) => [saintUrl(id), saintFile(id)]));

// compare() reads movable rules from saint.gr's pages by default; pass ours instead.
const rules = new Map([...entries].map(([id, e]) => [id, movable(id, e.dates[0], year)]));
const hagioi = loadHagioi(MAP_PATH);
const rows = compare(entries, hagioi, (id) => rules.get(id));
for (const r of rows) {
    // Names here start with an article ("Ὁ Ἅγιος ..."), which category() doesn't expect.
    const bare = norm(r.name).trim().replace(/^(ο|η|οι|αι|το|[α-ω]) +/u, "");
    r.category = bare === "αγιον πασχα" ? "Liturgical day" : category(bare);
}
writeOutput(rows, year, crawled);
const summary = STATUSES.map((s) => `${s}: ${rows.filter((r) => r.status === s).length}`).join(", ");
console.log(`${rows.length} entries for ${year} (${summary}) written to docs/`);
