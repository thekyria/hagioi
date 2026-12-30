#!/usr/bin/env node
// Builds docs/monasticrepublic-backlog.csv (+ .md): every commemoration on
// monasticrepublic.com's daily synaxarion, compared with public/data/.
//
//   npm run backlog:monasticrepublic            # crawl what isn't cached, then build
//   npm run backlog:monasticrepublic -- --offline   # rebuild from the cache only
//
// The site's terms forbid copying its content without written permission, so
// only names, dates and links are collected: no lives, images or audio.
//
// Day pages are read for one leap year, so February 29 is included. The site
// lists saints by fixed date only: reading 2027 and 2028 (Paschas 16 days
// apart) found no entry that moved with Pascha. Pages are cached in
// .cache/monasticrepublic/ (git-ignored). The crawl is deliberately slow
// (2 requests in flight, 1 s pause after each), about 3 minutes in total.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nameWords, primary, soundsAlike, stem } from "./lib/greek-names.mjs";
import { compare, decodeEntities, loadHagioi } from "./saint-gr-backlog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.monasticrepublic.com/synaxaristis";
const OFFLINE = process.argv.includes("--offline");
const CACHE = path.join(ROOT, ".cache/monasticrepublic");
const DOCS = path.join(ROOT, "docs");
// A fixed year, so a later rebuild gives the same result.
const YEAR = 2028;
const WORKERS = 2;
const PAUSE_MS = 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STATUSES = ["mapped", "new (checked)", "new", "same name, other date", "same date+name"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const iso = (date) => date.toISOString().slice(0, 10);
const dayFile = (day) => path.join(CACHE, `${day}.html`);

function allDays() {
    const days = [];
    for (let t = Date.UTC(YEAR, 0, 1); t < Date.UTC(YEAR + 1, 0, 1); t += 86400000) days.push(iso(new Date(t)));
    return days;
}

async function crawl(days) {
    const todo = days.filter((day) => !existsSync(dayFile(day)));
    if (!todo.length) return;
    if (OFFLINE) throw new Error(`${todo.length} day page(s) not cached (--offline)`);
    console.log(`Fetching ${todo.length} day page(s)...`);
    let next = 0;
    let done = 0;
    const worker = async () => {
        while (next < todo.length) {
            const day = todo[next++];
            for (let attempt = 1; attempt <= 3; attempt++) {
                try {
                    const res = await fetch(`${SITE}?d=${day}`, { signal: AbortSignal.timeout(30000) });
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    writeFileSync(dayFile(day), await res.text());
                    break;
                } catch (err) {
                    if (attempt === 3) console.warn(`${day}: ${err.cause?.code ?? err.message}`);
                    await sleep(5 * PAUSE_MS);
                }
            }
            if (++done % 100 === 0) console.log(`  ${done}/${todo.length}`);
            await sleep(PAUSE_MS);
        }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    const missing = days.filter((day) => !existsSync(dayFile(day))).length;
    if (missing) throw new Error(`${missing} day page(s) failed; run again to retry them`);
}

// The saints of one day, from the page's structured data (schema.org ItemList).
// A day without one must be empty on the page too, or the layout has changed.
function saintsOfDay(day) {
    const html = readFileSync(dayFile(day), "utf8");
    const json = html.match(/<script type="application\/ld\+json" id="mss-schema">([\s\S]*?)<\/script>/)?.[1];
    if (!json) throw new Error(`${day}: no structured data on the page`);
    const list = JSON.parse(json)["@graph"].find((g) => g["@type"] === "ItemList");
    if (!list && html.includes("mss-syntaxator__saint-card\" href")) throw new Error(`${day}: saints but no list`);
    return (list?.itemListElement ?? []).map((item) => ({
        id: new URL(item.url).pathname.replace("/synaxaristis/", ""),
        name: decodeEntities(item.name).replace(/\s+/g, " ").trim(),
    }));
}

// id -> { name, dates: [[month, day], ...] }
function parse(days) {
    const entries = new Map();
    for (const day of days) {
        const date = day.slice(5).split("-").map(Number);
        for (const { id, name } of saintsOfDay(day)) {
            if (!entries.has(id)) entries.set(id, { name, dates: [] });
            entries.get(id).dates.push(date);
        }
    }
    return entries;
}

// Rows of the saint.gr backlog on the same day with the same
// first name: a hint that the entry was already dealt with through saint.gr.
function saintGrIndex() {
    const file = path.join(DOCS, "saint-gr-backlog.csv");
    const byDay = new Map(); // "Jan 2" -> [[id, words]]
    for (const line of readFileSync(file, "utf8").trim().split("\n").slice(1)) {
        const fields = line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)
            .map((f) => f.replace(/,$/, "").replace(/^"|"$/g, "").replaceAll('""', '"'));
        const [id, name, feast] = fields;
        for (const label of feast.split("; ")) {
            if (!byDay.has(label)) byDay.set(label, []);
            byDay.get(label).push([id, nameWords(name)]);
        }
    }
    return (row) => {
        const labels = row.dates.map(([m, d]) => `${MONTHS[m - 1]} ${d}`);
        const names = primary(nameWords(row.name));
        return [...new Set(labels.flatMap((l) => byDay.get(l) ?? [])
            .filter(([, words]) => names.some((n) => words.some((w) => stem(w) === stem(n) || soundsAlike(n, w))))
            .map(([id]) => id))];
    };
}

const feastLabel = (r) => r.dates.map(([m, d]) => `${MONTHS[m - 1]} ${d}`).join("; ");

const csvField = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

function write(rows) {
    const saintGr = saintGrIndex();
    const lines = [["monasticrepublic_id", "name_el", "feast", "category", "status",
        "hagioi_candidates", "saint_gr_candidates", "url"]];
    for (const r of rows) {
        lines.push([r.id, r.name, feastLabel(r), r.category, r.status,
            r.match.join(" "), saintGr(r).join(" "), `${SITE}/${r.id}`]);
    }
    writeFileSync(path.join(DOCS, "monasticrepublic-backlog.csv"),
        lines.map((l) => l.map(csvField).join(",")).join("\n") + "\n");

    const count = (key, value) => rows.filter((r) => r[key] === value).length;
    const categories = [...new Set(rows.map((r) => r.category))]
        .sort((a, b) => count("category", b) - count("category", a));
    const unmatched = rows.filter((r) => r.status === "new" && !saintGr(r).length).length;
    writeFileSync(path.join(DOCS, "monasticrepublic-backlog.md"), `# Saint backlog from monasticrepublic.com

\`monasticrepublic-backlog.csv\` lists every commemoration on the daily pages of
[Monastic Republic's synaxarion](${SITE}) (in Greek), read for ${YEAR}. It is a
list of candidates for \`public/data/saints.json\`, not data to import.

**Only names, dates and links are collected.** The site's [terms of use](https://www.monasticrepublic.com/oroi-xrisis)
forbid copying or reusing its content without written permission, so don't copy its lives,
images or audio, and write bios from other sources.

To refresh it, run \`npm run backlog:monasticrepublic\` (see the comment at the top of
\`scripts/monasticrepublic-backlog.mjs\`).

## Columns

- \`monasticrepublic_id\` / \`url\`: the entry's path under \`/synaxaristis/\`.
- \`feast\`: the date it is listed on. The site has no movable feasts.
- \`category\`, \`status\`, \`hagioi_candidates\`: as in \`saint-gr-backlog.md\`, including that the
  statuses other than \`mapped\` and \`new (checked)\` are only a name-and-date guess.
- \`saint_gr_candidates\`: ids of saint.gr rows on the same day with the same first name. Check
  them in \`saint-gr-map.json\`: the entry may already be covered, or already skipped.

## monasticrepublic-map.json

Hand-checked links, in the same form as \`saint-gr-map.json\`:
\`{ "<month>/<slug>": "<hagioi id>" }\`, an array of ids, or \`null\` for checked and not in hagioi.

## Counts

| Status | Entries |
|---|---|
${STATUSES.map((s) => `| ${s} | ${count("status", s)} |`).join("\n")}
| **total** | **${rows.length}** |

| Category | Entries |
|---|---|
${categories.map((c) => `| ${c} | ${count("category", c)} |`).join("\n")}

${unmatched} \`new\` entries have no saint.gr candidate either.
`);
}

mkdirSync(CACHE, { recursive: true });
const days = allDays();
await crawl(days);
const rows = compare(parse(days), loadHagioi(path.join(DOCS, "monasticrepublic-map.json")),
    () => [null, null]); // fixed dates only
write(rows);
console.log(`${rows.length} entries: ${STATUSES.map((s) => `${s}: ${rows.filter((r) => r.status === s).length}`).join(", ")}`);
