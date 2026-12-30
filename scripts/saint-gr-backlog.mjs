#!/usr/bin/env node
// Builds docs/saint-gr-backlog.csv (+ .md): every commemoration on saint.gr's
// daily calendar, compared with the saints already in public/data/.
//
//   npm run backlog:saint-gr            # crawl what isn't cached yet, then build
//   npm run backlog:saint-gr -- --offline   # rebuild from the cache only
//
// Downloaded pages are cached in .cache/saint-gr/ (git-ignored), so an interrupted
// crawl resumes where it stopped. Delete that folder for a fresh crawl, e.g. in a
// new year: saint.gr's day pages show the current year's movable feasts.
//
// monasticrepublic-backlog.mjs imports the comparison with hagioi from this file.
//
// The crawl is deliberately slow (2 requests in flight, 1 s pause after each):
// about 365 day pages plus ~1,250 saint pages, roughly an hour in total.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { norm, words, nameWords, stem, primary, soundsAlike } from "./lib/greek-names.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.saint.gr";
const args = process.argv.slice(2);
const OFFLINE = args.includes("--offline");
const CACHE = path.resolve(argValue("--cache") ?? path.join(ROOT, ".cache/saint-gr"));
const OUT_DIR = path.resolve(argValue("--out") ?? path.join(ROOT, "docs"));
const DAYS_DIR = path.join(CACHE, "days");
const SAINTS_DIR = path.join(CACHE, "saints");
const WORKERS = 2;
const PAUSE_MS = 1000;

const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August",
    "September", "October", "November", "December"];
const MONTHS_EL = ["Ιανουαρίου", "Φεβρουαρίου", "Μαρτίου", "Απριλίου", "Μαΐου", "Ιουνίου", "Ιουλίου",
    "Αυγούστου", "Σεπτεμβρίου", "Οκτωβρίου", "Νοεμβρίου", "Δεκεμβρίου"];
const STATUSES = ["mapped", "new (checked)", "new", "same name, other date", "same date+name"];
// Hand-checked links from saint.gr entries to the hagioi saints that cover them.
const MAP_PATH = path.join(ROOT, "docs/saint-gr-map.json");

// JS `\w` and `\b` are ASCII-only, even with the `u` flag; these work for Greek.
const W = "[\\p{L}\\p{N}_]";
const B = `(?<!${W})`; // start-of-word boundary
const E = `(?!${W})`;  // end-of-word boundary

function argValue(name) {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
}

// ---------------------------------------------------------------- crawling

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pad = (n) => String(n).padStart(2, "0");
const dayFile = (m, d) => path.join(DAYS_DIR, `${pad(m)}-${pad(d)}.html`);
const saintFile = (id) => path.join(SAINTS_DIR, `${id}.html`);

// Fetches each [url, file] job not cached yet, WORKERS at a time.
async function crawl(label, jobs) {
    const todo = jobs.filter(([, file]) => !existsSync(file));
    if (!todo.length) return;
    if (OFFLINE) {
        console.warn(`${label}: ${todo.length} page(s) not cached, skipped (--offline)`);
        return;
    }
    console.log(`${label}: fetching ${todo.length} page(s)...`);
    let done = 0;
    let next = 0;
    const worker = async () => {
        while (next < todo.length) {
            const [url, file] = todo[next++];
            for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                    // Pages that don't exist (e.g. Feb 29 outside leap years) redirect home.
                    const res = await fetch(url, { redirect: "manual" });
                    if (res.status === 200) writeFileSync(file, await res.text());
                    else if (res.status < 300 || res.status >= 400) console.warn(`${url}: HTTP ${res.status}`);
                    break;
                } catch (err) {
                    if (attempt === 2) console.warn(`${url}: ${err.cause?.code ?? err.message}`);
                }
                await sleep(5 * PAUSE_MS);
            }
            if (++done % 100 === 0) console.log(`  ${done}/${todo.length}`);
            await sleep(PAUSE_MS);
        }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
}

// Same algorithm as getOrthodoxPascha() in public/script.js.
export function getOrthodoxPascha(year) {
    const a = year % 4;
    const b = year % 7;
    const c = year % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const julianMonth = Math.floor((d + e + 114) / 31);
    const julianDay = ((d + e + 114) % 31) + 1;
    const julianToGregorianDays = Math.floor(year / 100) - Math.floor(year / 400) - 2;
    return new Date(Date.UTC(year, julianMonth - 1, julianDay + julianToGregorianDays));
}

// Day pages list movable feasts under this year's date, which looks fixed. The
// saint's own page says which it is, but fetching every saint page would take
// hours, so only fetch those on days a movable feast can fall on.
function mayBeMovable(year, [m, d]) {
    const date = new Date(Date.UTC(year, m - 1, d));
    const offset = Math.round((date - getOrthodoxPascha(year)) / 86400000);
    const weekday = date.getUTCDay();
    return weekday === 0                                   // Sundays (also Nativity/council-relative ones)
        || (weekday === 6 && offset >= -71 && offset <= 70) // Saturdays of the Triodion/Pentecostarion
        || (offset >= -7 && offset <= 7)                    // Holy and Bright Weeks
        || [-48, 24, 25, 38, 39, 49, 50].includes(offset);   // Clean Monday, Mid-Pentecost, Ascension, Holy Spirit...
}

// ---------------------------------------------------------------- parsing

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
    times: "×", thinsp: " ", bull: "•", laquo: "«", raquo: "»" };

export function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
        return NAMED_ENTITIES[e] ?? m;
    });
}

const RE_LITURGICAL = new RegExp(`^(${W}΄ )?(κυριακη|ψυχοσαββατο|καθαρα|μεγαλη |μεγαλο |τελωνου|μεσοπεντηκοστη|αποδοση|τησ αναληψεωσ|αγιο πασχα|αγιο πνευμα|ζωοδοχοσ πηγη|ανασταση του λαζαρου|αγιων παντων$)`, "u");
const RE_LORD = new RegExp(`${B}(κυριου|χριστου|σωτηροσ|μεταμορφωσισ|υψωσισ|περιτομη|υπαπαντη|βαπτισισ|θεοφανεια|γεννησισ του)`, "u");
const RE_THEOTOKOS = new RegExp(`${B}(παναγια|θεοτοκου|θεοτοκοσ|υπεραγια)`, "u");
const RE_OTHER = new RegExp(`${B}(εγκαινια|θαυμα${E}|θαυματοσ|ανευρεσ|ευρεσισ|καταθεσ|προσκυνησισ|μεταθεσ)`, "u");

// Rough keyword guess at what kind of commemoration this is.
export function category(name) {
    const n = norm(name);
    const first = words(n)[0] ?? "";
    if (RE_LITURGICAL.test(n.trim())) return "Liturgical day";
    if (RE_LORD.test(n) && !first.includes("αγι")) return "Feast of the Lord";
    if (RE_THEOTOKOS.test(n)) return "Theotokos / icon";
    if (first.startsWith("συναξ")) return "Synaxis";
    if (n.includes("ανακομιδ") || n.includes("λειψαν") || n.includes("καρα")) return "Relics / translation";
    if (RE_OTHER.test(n)) return "Commemoration (other)";
    return "Saint";
}

// Every entry on the day pages: id -> { name, dates: [[month, day], ...] }, plus
// the year the pages were rendered for and when they were crawled.
function parseDayPages() {
    const entries = new Map();
    let year;
    let crawled = 0;
    for (let m = 1; m <= 12; m++) {
        for (let d = 1; d <= 31; d++) {
            const file = dayFile(m, d);
            if (!existsSync(file)) continue;
            crawled = Math.max(crawled, statSync(file).mtimeMs);
            const html = readFileSync(file, "utf8");
            year ??= Number(html.match(/Στις \d+ \S+ (\d{4}) εορτάζουν/)?.[1]);
            const cards = html.matchAll(/<div class="w3-quarter[^"]*">\s*<a [^>]*href="\/(\d+)\/saint\.aspx"[^>]*>([\s\S]*?)<\/a>/g);
            for (const [, id, inner] of cards) {
                const alt = inner.match(/alt="([^"]*)"/);
                const name = (alt ? decodeEntities(alt[1]) : inner.replace(/<[^>]+>|\s+/g, " "))
                    .replace(/\s+/g, " ").trim();
                if (!entries.has(Number(id))) entries.set(Number(id), { name, dates: [] });
                const { dates } = entries.get(Number(id));
                if (!dates.some(([dm, dd]) => dm === m && dd === d)) dates.push([m, d]);
            }
        }
    }
    if (!entries.size) throw new Error(`No day pages in ${DAYS_DIR}`);
    if (!year) throw new Error("Couldn't read the calendar year from the day pages");
    return { entries, year, crawled: new Date(crawled) };
}

// [paschaOffset, otherRule] from the saint's own page, if it was fetched:
// [n, null] for Pascha-relative feasts, [null, text] for other movable ones,
// [null, null] for fixed ones (or no page).
function feastRule(id) {
    const file = saintFile(id);
    if (!existsSync(file)) return [null, null];
    const text = decodeEntities(readFileSync(file, "utf8").replace(/<[^>]+>/g, " "));
    const m = text.match(/Τύπος εορτής:([\s\S]*?)Άγιοι που εορτάζουν/);
    if (!m) return [null, null];
    let rule = m[1].replace(/\s+/g, " ").trim();
    if (rule.startsWith("Σταθερή")) return [null, null]; // fixed
    const pascha = rule.match(new RegExp(`Εορτάζει (\\d+) ημέρ${W}* (μετά|πριν) το Άγιο Πάσχα`, "u"));
    if (pascha) return [Number(pascha[1]) * (pascha[2] === "μετά" ? 1 : -1), null];
    if (rule.replace(/\.+$/, "") === "Με βάση το Πάσχα") return [0, null]; // Pascha itself
    rule = rule.replace("Ειδικός υπολογισμός. ", "");
    const sunday = rule.match(new RegExp(`^Εορτάζει (την Κυριακή|το Σάββατο) μεταξύ (\\d+) και (\\d+) (${W}+) εκάστου έτους\\.?$`, "u"));
    if (sunday && MONTHS_EL.includes(sunday[4])) {
        const day = sunday[1].includes("Κυριακή") ? "Sunday" : "Saturday";
        const month = MONTHS_EN[MONTHS_EL.indexOf(sunday[4])].slice(0, 3);
        return [null, `${day} between ${month} ${sunday[2]}-${sunday[3]}`];
    }
    if (/^Όταν το έτος είναι δίσεκτο εορτάζει στις 29 Φεβρουαρίου, αλλιώς στις 28 Φεβρουαρίου\.?$/.test(rule)) {
        return [null, "Feb 29 (Feb 28 in non-leap years)"];
    }
    return [null, rule]; // rare rules stay in saint.gr's Greek wording
}

// ---------------------------------------------------------------- comparing

export function loadHagioi(mapPath = MAP_PATH) {
    const saints = JSON.parse(readFileSync(path.join(ROOT, "public/data/saints.json"), "utf8"));
    const el = JSON.parse(readFileSync(path.join(ROOT, "public/data/saints.el.json"), "utf8"));
    const byDate = new Map(); // "m-d" -> [[id, Set(tokens), [sound keys]]]
    const byOffset = new Map(); // paschaOffset -> [[id, Set(tokens), [sound keys]]]
    const byToken = new Map(); // token -> [id]
    const allTokens = new Map(); // id -> Set(tokens)
    const push = (map, key, value) => map.set(key, [...(map.get(key) ?? []), value]);
    const fixedDay = (label) => {
        const m = (label ?? "").match(new RegExp(`^(${W}+) (\\d+)$`, "u"));
        return m && MONTHS_EN.includes(m[1]) ? `${MONTHS_EN.indexOf(m[1]) + 1}-${Number(m[2])}` : null;
    };
    for (const s of saints) {
        const ws = nameWords(el[s.id]?.name ?? "");
        const toks = new Set(ws.map(stem));
        const entry = [s.id, toks, ws];
        // The main date and the other dates (second commemorations, relics): saint.gr often
        // lists those as entries of their own. Icon feasts are left out: they are matched by
        // hand, and the Theotokos has hundreds of them ("Μαρία" would match every Μάρθα).
        const days = new Set();
        const offsets = new Set();
        const isIcon = (f) => f.location !== undefined && s.locations[f.location]?.kind === "icon";
        for (const f of [s, ...(s.otherFeasts ?? []).filter((f) => !isIcon(f))]) {
            if ("paschaOffset" in f) offsets.add(f.paschaOffset);
            else if (!("nextWeekday" in f) && fixedDay(f.feastDay)) days.add(fixedDay(f.feastDay));
        }
        for (const d of days) push(byDate, d, entry);
        for (const o of offsets) push(byOffset, o, entry);
        for (const t of toks) push(byToken, t, s.id);
        allTokens.set(s.id, toks);
    }
    const mapped = existsSync(mapPath) ? JSON.parse(readFileSync(mapPath, "utf8")) : {};
    return { byDate, byOffset, byToken, allTokens, mapped };
}

export function compare(entries, hagioi, ruleOf = feastRule) {
    const rows = [];
    for (const [id, { name, dates }] of entries) {
        const ws = nameWords(name);
        const toks = ws.map(stem);
        const [offset, other] = ruleOf(id);
        let status = "new";
        let match = [];
        if (id in hagioi.mapped && hagioi.mapped[id] === null) {
            // Checked by hand and not in hagioi (a null in docs/saint-gr-map.json).
            rows.push({ id, name, dates, offset, other, status: "new (checked)", match, category: category(name) });
            continue;
        }
        if (id in hagioi.mapped) {
            // Checked by hand (docs/saint-gr-map.json), so no guessing needed.
            match = [hagioi.mapped[id]].flat();
            rows.push({ id, name, dates, offset, other, status: "mapped", match, category: category(name) });
            continue;
        }
        // Icon feasts of the Theotokos belong on the `theotokos` entry; their names
        // ("Σύναξη της Παναγίας ...") say nothing a first-name match could use, and
        // "Παναγία" stems the same as "Παναγιώτης".
        const cat = category(name);
        if (cat === "Theotokos / icon") {
            rows.push({ id, name, dates, offset, other, status, match, category: cat });
            continue;
        }
        // Same first name on the same day (or Pascha offset): probably already there. On the
        // same day a looser comparison by sound is safe enough to catch spelling variants.
        const sameDay = offset !== null ? [hagioi.byOffset.get(offset) ?? []]
            : other === null ? dates.map(([m, d]) => hagioi.byDate.get(`${m}-${d}`) ?? []) : [];
        const names = primary(ws);
        for (const [hid, htoks, hwords] of sameDay.flat()) {
            const same = names.some((w) => htoks.has(stem(w)) || hwords.some((h) => soundsAlike(w, h)));
            if (same && !match.includes(hid)) match.push(hid);
        }
        if (match.length) {
            status = "same date+name";
        } else if (toks.length && hagioi.byToken.has(toks[0])) {
            status = "same name, other date";
            const shared = (hid) => [...hagioi.allTokens.get(hid)].filter((t) => toks.includes(t)).length;
            match = [...hagioi.byToken.get(toks[0])].sort((a, b) => shared(b) - shared(a)).slice(0, 3);
        }
        rows.push({ id, name, dates, offset, other, status, match, category: category(name) });
    }
    // Pascha-relative feasts first (by offset), then fixed, then other movable ones.
    const group = (r) => (r.offset !== null ? 0 : r.other === null ? 1 : 2);
    return rows.sort((a, b) => group(a) - group(b)
        || (group(a) === 0 ? a.offset - b.offset : a.dates[0][0] - b.dates[0][0] || a.dates[0][1] - b.dates[0][1])
        || a.id - b.id);
}

// ---------------------------------------------------------------- output

const fmtDay = ([m, d]) => `${MONTHS_EN[m - 1].slice(0, 3)} ${d}`;

function feastLabel(r) {
    if (r.offset !== null) return r.offset ? `Pascha${r.offset > 0 ? "+" : ""}${r.offset}` : "Pascha";
    if (r.other) return `movable: ${r.other}`;
    return r.dates.map(fmtDay).join("; ");
}

const csvField = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

function writeCsv(file, rows) {
    const lines = [["saint_gr_id", "name_el", "feast", "pascha_offset", "category", "status", "hagioi_candidates", "url"]];
    for (const r of rows) {
        lines.push([r.id, r.name, feastLabel(r), r.offset ?? "", r.category, r.status,
            r.match.join(" "), `${SITE}/${r.id}/saint.aspx`]);
    }
    writeFileSync(file, lines.map((l) => l.map(csvField).join(",")).join("\n") + "\n");
}

// Counts per key, most common first (ties in first-seen order).
function countBy(rows, key) {
    const counts = new Map();
    for (const r of rows) counts.set(r[key], (counts.get(r[key]) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
}

function writeMarkdown(file, rows, year, crawled) {
    const statusCounts = new Map(countBy(rows, "status"));
    const movable = rows.filter((r) => r.offset !== null || r.other).length;
    const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
    const md = `# Saint backlog from saint.gr

\`saint-gr-backlog.csv\` lists every commemoration on the daily calendar pages of
[saint.gr](https://www.saint.gr/) (Ορθόδοξος Συναξαριστής), crawled on ${crawled.toISOString().slice(0, 10)}. It is a
backlog of candidates for \`public/data/saints.json\`, not data to import as-is: names are in
Greek as saint.gr writes them, and bios/locations still need to be researched from sources we
are allowed to use (don't copy saint.gr's texts or icons).

To refresh it, run \`npm run backlog:saint-gr\` (see the comment at the top of
\`scripts/saint-gr-backlog.mjs\`).

## Columns

- \`saint_gr_id\` / \`url\`: the saint's page on saint.gr.
- \`name_el\`: name as listed on saint.gr (some entries group several saints).
- \`feast\`: the fixed date(s) the entry appears on the saint.gr calendar, or \`Pascha+N\` /
  \`Pascha-N\` for Pascha-relative feasts.${leap ? "" : ` Feb 29 saints show up under Feb 28 (${year} isn't a
  leap year).`}
- \`pascha_offset\`: the same offset as a number, ready for the \`paschaOffset\` field. It was read
  from each entry's own saint.gr page, but only for entries whose ${year} date could be a movable
  one (Sundays, Triodion/Pentecostarion Saturdays, Holy and Bright Weeks, Ascension, etc.).
  Other entries are assumed fixed. Movable feasts that aren't Pascha-relative say
  \`movable: <rule>\` in \`feast\`, mostly "Sunday between Dec 11-17"-style rules (e.g. the
  Sunday of the Forefathers or local synaxes), which the app doesn't support yet. A few rare
  rules are left in saint.gr's Greek wording.
- \`category\`: rough keyword guess: Saint, Liturgical day (e.g. Sunday of the Prodigal Son),
  Theotokos / icon, Feast of the Lord, Synaxis, Relics / translation, Commemoration (other).
- \`status\`: whether the entry is already in hagioi.
  - \`mapped\`: yes, checked by hand and recorded in \`saint-gr-map.json\` (see below).
  - \`new (checked)\`: no, checked by hand (a \`null\` in \`saint-gr-map.json\`). Usually a saint
    who shares a name and a day with a hagioi saint but is someone else.

  The other statuses are a heuristic comparison with \`saints.el.json\` (Greek first name,
  ignoring accents, titles and declension endings):
  - \`new\`: no saint in hagioi shares the first name. Theotokos / icon entries are always
    \`new\` until linked by hand (they belong on the \`theotokos\` entry).
  - \`same name, other date\`: a hagioi saint shares the first name but on a different date.
    Usually a different saint, sometimes the same one under another calendar.
  - \`same date+name\`: a hagioi saint with the same first name is commemorated on the same day
    (or the same Pascha offset), counting its \`otherFeasts\` (second commemorations, relics; not
    icons). Probably already present, but not always (e.g. two Sylvesters on Jan 2). On the same
    day names are also compared by rough sound, so spelling variants match: names saint.gr writes
    in Latin letters (Cuthbert / Κουθβέρτος), one vowel apart (Σαρβάτος / Σερβάτιος), and number
    words (Σαράντα / Τεσσαράκοντα). This also matches some different saints with similar names
    (Φωτεινός / Φωτεινή).
- \`hagioi_candidates\`: for \`mapped\`, the hagioi \`id\`(s) the entry maps to; otherwise the \`id\`s
  that triggered the status (for "other date", the top 3 by shared name words).

The heuristic statuses are approximate in both directions, so still do the duplicate check
described in \`CLAUDE.md\` before adding anything.

## saint-gr-map.json

\`saint-gr-map.json\` links saint.gr ids to the hagioi saints that cover them:
\`{ "<saint.gr id>": "<hagioi id>" }\`, or an array of ids when one saint.gr entry is covered by
several hagioi saints (e.g. Sts. Peter and Paul). It only holds links someone has checked, and
\`npm run validate\` makes sure every hagioi id in it exists. Add an entry whenever a saint from
the backlog is added to hagioi, or an existing saint is found to match one.

- Several saint.gr ids may map to the same saint: a translation of relics or a feast of an
  icon is an extra location on the saint, not a separate saint (see AGENTS.md).
- \`"<saint.gr id>": null\` records that the entry was checked and is not in hagioi, so the
  heuristic doesn't keep flagging it. Replace the \`null\` with the id once the saint is added.
- A group entry (e.g. "St. X and those with him") maps to the hagioi saint for its first-named
  saint, even if the companions aren't separate entries in hagioi.

## Counts

| Status | Entries |
|---|---|
${STATUSES.map((s) => `| ${s} | ${statusCounts.get(s) ?? 0} |`).join("\n")}
| **total** | **${rows.length}** |

| Category | Entries |
|---|---|
${countBy(rows, "category").map(([c, n]) => `| ${c} | ${n} |`).join("\n")}

${movable} entries are movable feasts.
`;
    writeFileSync(file, md);
}

// ---------------------------------------------------------------- main

// Shared with scripts/synaxarion-backlog.mjs, which imports this file.
export { MONTHS_EN, STATUSES, countBy, crawl, csvField, feastLabel, mayBeMovable, norm, pad };

async function main() {
    mkdirSync(DAYS_DIR, { recursive: true });
    mkdirSync(SAINTS_DIR, { recursive: true });

    const dayJobs = [];
    for (let m = 1; m <= 12; m++) {
        for (let d = 1; d <= new Date(Date.UTC(2000, m, 0)).getUTCDate(); d++) { // 2000: leap year, so Feb 29 is tried
            dayJobs.push([`${SITE}/${pad(m)}/${pad(d)}/index.aspx`, dayFile(m, d)]);
        }
    }
    await crawl("Day pages", dayJobs);

    const { entries, year, crawled } = parseDayPages();
    const saintJobs = [...entries]
        .filter(([, e]) => e.dates.some((date) => mayBeMovable(year, date)))
        .map(([id]) => [`${SITE}/${id}/saint.aspx`, saintFile(id)]);
    await crawl("Saint pages (possible movable feasts)", saintJobs);

    const rows = compare(entries, loadHagioi());
    mkdirSync(OUT_DIR, { recursive: true });
    writeCsv(path.join(OUT_DIR, "saint-gr-backlog.csv"), rows);
    writeMarkdown(path.join(OUT_DIR, "saint-gr-backlog.md"), rows, year, crawled);
    const summary = STATUSES.map((s) => `${s}: ${rows.filter((r) => r.status === s).length}`).join(", ");
    console.log(`${rows.length} entries for ${year} (${summary}) written to ${path.relative(ROOT, OUT_DIR) || "."}/`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
