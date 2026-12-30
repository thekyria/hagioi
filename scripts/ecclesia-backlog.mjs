#!/usr/bin/env node
// Builds docs/ecclesia-backlog.csv (+ .md): the names on the daily pages of the
// Church of Greece's synaxarion (ecclesiagreece.gr), compared with the saints
// already in public/data/ and with the saint.gr backlog (docs/saint-gr-backlog.csv
// and docs/saint-gr-map.json).
//
//   npm run backlog:ecclesia              # crawl what isn't cached yet, then build
//   npm run backlog:ecclesia -- --offline   # rebuild from the cache only
//
// Downloaded pages are cached in .cache/ecclesia/ (git-ignored), so an interrupted
// crawl resumes where it stopped. Delete that folder for a fresh crawl.
//
// The site has no page or id per saint: each day is one article that opens with a
// paragraph naming everyone commemorated, mostly in the genitive ("Μαρτύρων
// Βασιλείου του εξ Αγκύρας, Θεοπέμπτου..."). The names are cut out of that text by
// rule, so expect some rows that are wrong or aren't people.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsvLine } from "./lib/csv.mjs";
import { nameWords, norm, primary, soundsAlike, stem, words } from "./lib/greek-names.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.ecclesiagreece.gr/ecclesiajoomla/index.php/el";
const OFFLINE = process.argv.includes("--offline");
const CACHE = path.join(ROOT, ".cache/ecclesia");
const PAUSE_MS = 1000;

const MONTH_SLUGS = ["ianouarios", "phebrouarios", "martios", "aprilios", "maios", "iounios",
    "ioulios", "augoustos", "septembrios", "oktobrios", "noembrios", "dekembrios"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August",
    "September", "October", "November", "December"];
const MONTHS_EL = ["ιανουαριου", "φεβρουαριου", "μαρτιου", "απριλιου", "μαιου", "ιουνιου",
    "ιουλιου", "αυγουστου", "σεπτεμβριου", "οκτωβριου", "νοεμβριου", "δεκεμβριου"].map((m) => norm(m));

// Words before a name, or that are not one: titles (mostly genitive), feast words.
const SKIP = new Set(words(norm(`άγιος αγία άγιοι αγίου αγίας αγίων όσιος οσία όσιοι οσίου οσίας οσίων
    μάρτυς μάρτυρας μάρτυρες μάρτυρος μαρτύρων μαρτύρου ιερομάρτυρος ιερομαρτύρων ιερομάρτυρας
    οσιομάρτυρος οσιομαρτύρων νεομάρτυρος νεομαρτύρων νεοφανούς νέου νέας μεγαλομάρτυρος
    μεγαλομάρτυρας μεγαλομαρτύρων πρωτομάρτυρος πρωτομάρτυρα παρθενομάρτυρος παρθενομαρτύρων
    οσιοπαρθενομάρτυρος οσιοπαρθενομαρτύρων ισαποστόλου ισαποστόλων αποστόλου αποστόλων
    ευαγγελιστού ευαγγελιστή προφήτου προφήτη προφήτιδος δικαίου δικαίων δικαίας ομολογητού
    ομολογητών πατρός πατέρων μητρός ημών εν των του της τον την και ο η οι τα το
    ενδόξου ενδόξων πανευφήμου θαυματουργού επισκόπου επισκόπων αρχιεπισκόπου πατριάρχου
    πατριαρχών πάπα ηγουμένου ηγουμένης πρεσβυτέρου διακόνου βασιλέως βασιλίσσης οσιωτάτου
    ανακομιδή ανακομιδής λειψάνων λειψάνου τιμίων τιμίου τιμίας ιερού ιεράς ιερών εύρεσις
    μετακομιδή μετάθεσις κατάθεσις ανάμνησις μνήμη μνήμην σύναξις σύναξη εγκαίνια ναού
    σωτήρος χριστού ιησού κυρίου θεοφόρου προεόρτια προεόρτιος απόδοσις εορτής εορτή προσκύνησις αλύσεως κάρας εικόνος εικόνας
    φώτων ρώσου ρώσων τεσσάρων αυτού αυτής αυτών συνοδείας συνοδεία άλλων έτεροι ετέρων παίδων τέκνων`)));

// First words (lowercase in the text) that open a description rather than a name.
const DESCRIPTION = /^(του|της|των|τον|την|ο|η|εν|εκ|εξ|από|επισκόπου|επισκόπων|αρχιεπισκόπου|πατριάρχου|πατριαρχών|ηγουμένου|ηγουμένης|πάπα|βασιλέως)$/u;
const RE_TITLE = /^(οσι|ιερομαρτ|νεομαρτ|μεγαλομαρτ|μαρτυρ|προφητ|ευαγγελιστ|(αγιου|αγιων|αγιασ|αποστολου|πατροσ)$)/u;

// Feasts that are not about a saint; matched against the start of a sentence.
const NOT_SAINT = /^\s*(τα |η |ο )?(κατα σαρκα|αγια θεοφανεια|υπαπαντη|ευαγγελισμοσ|μεταμορφωσ|υψωσισ|κοιμησισ τησ υπεραγιασ|γενεσιον τησ υπεραγιασ|εισοδια|χριστουγεννα|γεννησισ του κυριου)/u;
const RE_THEOTOKOS = /(θεοτοκου|θεοτοκοσ|υπεραγιασ|παναγιασ)/u;

// ---------------------------------------------------------------- crawling

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function page(file, url) {
    if (existsSync(file)) return readFileSync(file, "utf8");
    if (OFFLINE) return null;
    const res = await fetch(url);
    await sleep(PAUSE_MS);
    if (!res.ok) { console.warn(`${url}: HTTP ${res.status}`); return null; }
    const html = await res.text();
    writeFileSync(file, html);
    return html;
}

// ---------------------------------------------------------------- parsing

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", laquo: "«", raquo: "»",
    lsquo: "‘", rsquo: "’", ndash: "–", mdash: "—", middot: "·" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === "#"
    ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    : ENTITIES[e] ?? m));

// Removes tags, again until nothing changes: one pass could leave a new one behind.
function stripTags(s) {
    let previous;
    do {
        previous = s;
        s = s.replace(/<[^>]*>/g, "");
    } while (s !== previous);
    return s;
}

const text = (html) => decode(stripTags(html.replace(/<br[^>]*>|<\/(p|div|h\d)>/gi, "\n")))
    .replace(/[^\S\n]+/g, " ");

// Article ids linked from a month page.
const dayIds = (html) => [...new Set([...html.slice(html.indexOf("<main"), html.indexOf("</main>"))
    .matchAll(/view=article&(?:amp;)?id=(\d+)/g)].map((m) => m[1]))];

// { date: [month, day], summary } from a day article; the summary is its first
// paragraph after the "2 Ιανουαρίου" heading.
function parseDay(html) {
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const lines = text(main).split("\n").map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
        const m = norm(lines[i]).trim().match(/^(\d{1,2})η? +(\S+)$/u);
        const month = m ? MONTHS_EL.indexOf(m[2]) + 1 : 0;
        if (month && lines[i + 1]) return { date: [month, Number(m[1])], summary: lines[i + 1] };
    }
    return null;
}

// [{ name, phrase }]: one per name in the day's summary paragraph.
function names(summary) {
    const clean = summary
        .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")  // a missing space: "ΟσίωνΑβίβου"
        .replace(/\([^)]*\)/g, " ")          // (†320), (1)
        .replace(/«[^»]*»/g, " ")            // nicknames and quotes
        .replace(/(?<!\p{L})Κ(ων)?\s*[\/.]?\s*[Ππ]όλεως/gu, " ") // Constantinople, abbreviated
        .replace(/\p{L}+\s*\/\s*\p{L}+/gu, " ")  // Θεσ/νίκης
        .replace(/(?<!\p{L})(Μ|αγ|Αγ)\./gu, "$1"); // abbreviations, not sentence ends
    const out = [];
    for (const sentence of clean.split(/[.·;:](?!\p{Ll})/u)) {
        const n = norm(sentence).replace(/\s+/g, " ").trim();
        if (NOT_SAINT.test(n)) continue;
        if (RE_THEOTOKOS.test(n)) {
            out.push({ name: sentence.trim(), phrase: sentence.trim(), theotokos: true });
            continue;
        }
        for (const part of sentence.split(/,| κα[ιί] /iu)) {
            const all = part.match(/[\p{L}\p{M}’']+/gu) ?? [];
            // "του εν Μυτιλήνη", "επισκόπου Παρίου": a description of the one before,
            // unless it also has a saint's title ("του Οσίου Ακακίου").
            if (DESCRIPTION.test(all[0] ?? "") && !all.some((w) => RE_TITLE.test(norm(w).trim()))) continue;
            // What follows "εν", "εκ" or "εξ" is a place.
            const ws = all.filter((w, i) => !["εν", "εκ", "εξ"].includes(norm(all[i - 1] ?? "").trim()));
            const name = ws.find((w) => /^\p{Lu}/u.test(w) && !SKIP.has(norm(w).trim()));
            if (name && name.length > 2) {
                out.push({ name, phrase: part.replace(/\s+/g, " ").trim() });
            }
        }
    }
    return out;
}

// ---------------------------------------------------------------- comparing

function loadHagioi() {
    const read = (f) => JSON.parse(readFileSync(path.join(ROOT, "public/data", f), "utf8"));
    const el = read("saints.el.json");
    const byDate = new Map(); // "Month day" -> [[id, [name words]]]
    const byStem = new Map(); // stem of the first name -> [id]
    for (const s of read("saints.json")) {
        const ws = nameWords(el[s.id]?.name ?? "");
        const isIcon = (f) => f.location !== undefined && s.locations[f.location]?.kind === "icon";
        for (const f of [s, ...(s.otherFeasts ?? []).filter((f) => !isIcon(f))]) {
            if ("paschaOffset" in f || "nextWeekday" in f) continue;
            byDate.set(f.feastDay, [...(byDate.get(f.feastDay) ?? []), [s.id, ws]]);
        }
        for (const w of primary(ws)) byStem.set(stem(w), [...(byStem.get(stem(w)) ?? []), s.id]);
    }
    return { byDate, byStem };
}

// Likely nominatives of a third-declension genitive, which plain stemming misses
// (Ζήνωνος -> Ζήνων, Λέοντος -> Λέων, Μάμαντος -> Μάμας). Words are already normalised.
const ENDINGS = [[/ωνοσ$/, "ων"], [/οντοσ$/, "ων"], [/εντοσ$/, "ησ"], [/αντοσ$/, "ασ"],
    [/ωροσ$/, "ωρ"], [/ιδοσ$/, "ισ"]];
const nominatives = (word) => ENDINGS.filter(([re]) => re.test(word)).map(([re, to]) => word.replace(re, to));

// saint.gr's fixed-date entries by day: "Jan 2" -> [[id, [name words], linked]].
// "linked" says whether the hand-checked map ties the entry to a hagioi saint.
function loadSaintGr() {
    const read = (f) => readFileSync(path.join(ROOT, "docs", f), "utf8");
    const map = JSON.parse(read("saint-gr-map.json"));
    const [head, ...rows] = read("saint-gr-backlog.csv").trim().split("\n").map(parseCsvLine);
    const col = (row, name) => row[head.indexOf(name)];
    const byDay = new Map();
    for (const row of rows) {
        const id = col(row, "saint_gr_id");
        for (const day of col(row, "feast").split("; ")) {
            byDay.set(day, [...(byDay.get(day) ?? []), [id, nameWords(col(row, "name_el")), Boolean(map[id])]]);
        }
    }
    return byDay;
}

const similar = (forms, names) => names.some((h) => forms.some((w) => stem(h) === stem(w) || soundsAlike(w, h)));

function compare({ name, theotokos }, date, hagioi, saintGr) {
    if (theotokos) return { status: "theotokos (check by hand)", match: [] };
    const [word] = nameWords(name);
    if (!word) return null;
    const forms = [word, ...nominatives(word)];
    const match = (hagioi.byDate.get(date) ?? [])
        .filter(([, ws]) => similar(forms, ws))
        .map(([id]) => id);
    if (match.length) return { status: "same date+name", match: [...new Set(match)] };
    // "August 1" -> "Aug 1", as the saint.gr backlog writes days.
    const [month, day] = date.split(" ");
    const entries = (saintGr.get(`${month.slice(0, 3)} ${day}`) ?? []).filter(([, ws]) => similar(forms, ws));
    if (entries.length) {
        const linked = entries.filter(([, , isLinked]) => isLinked);
        const hits = linked.length ? linked : entries;
        return { status: linked.length ? "saint.gr: linked" : "saint.gr: not added", match: [], saintGr: hits.map(([id]) => id) };
    }
    const others = [...new Set(forms.flatMap((w) => hagioi.byStem.get(stem(w)) ?? []))];
    return others.length ? { status: "same name, other date", match: others.slice(0, 3) } : { status: "new", match: [] };
}

// ---------------------------------------------------------------- main

mkdirSync(CACHE, { recursive: true });
const ids = [];
for (const slug of MONTH_SLUGS) {
    const html = await page(path.join(CACHE, `month-${slug}.html`), `${SITE}/alla/synaxaristes/${slug}`);
    if (html) ids.push(...dayIds(html));
}

const hagioi = loadHagioi();
const saintGr = loadSaintGr();
const rows = [];
const days = new Set();
let crawled = 0;
for (const id of ids) {
    const url = `${SITE}/?option=com_content&view=article&id=${id}`;
    const file = path.join(CACHE, `day-${id}.html`);
    const html = await page(file, url);
    if (!html) continue;
    const day = parseDay(html);
    if (!day) { console.warn(`${url}: no day heading found`); continue; }
    crawled = Math.max(crawled, statSync(file).mtimeMs);
    const [month, d] = day.date;
    const date = `${MONTHS_EN[month - 1]} ${d}`;
    days.add(date);
    for (const entry of names(day.summary)) {
        const result = compare(entry, date, hagioi, saintGr);
        if (result) rows.push({ month, d, date, ...entry, ...result, url });
    }
}
if (!rows.length) throw new Error(`No day pages in ${CACHE}`);
rows.sort((a, b) => a.month - b.month || a.d - b.d); // stable: keeps the page's order

const csvField = (v) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const lines = [["feast", "name_el", "phrase_el", "status", "hagioi_candidates", "saint_gr_ids", "url"],
    ...rows.map((r) => [r.date, r.name, r.phrase, r.status, r.match.join(" "), r.saintGr?.join(" ") ?? "", r.url])];
writeFileSync(path.join(ROOT, "docs/ecclesia-backlog.csv"),
    lines.map((l) => l.map(csvField).join(",")).join("\n") + "\n");

const counts = new Map();
for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
writeFileSync(path.join(ROOT, "docs/ecclesia-backlog.md"), `# Saint backlog from the Church of Greece

\`ecclesia-backlog.csv\` lists the names on the daily pages of the
[synaxarion of the Church of Greece](${SITE}/alla/synaxaristes), crawled on
${new Date(crawled).toISOString().slice(0, 10)} (${days.size} days). It is a list of candidates to check, not data to
import: don't copy the site's texts. Refresh it with \`npm run backlog:ecclesia\`.

## How rough it is

The site has no page or id per saint, only one paragraph per day, mostly in the genitive. The
script cuts names out of it by rule, so some rows are wrong, aren't people, or repeat a person,
and some names are missed. Read the day's page before acting on a row. Movable feasts are not
covered, only the fixed calendar days.
September 24 is missing: the site's link for that day opens an unrelated page. Days that are
only a feast of the Lord have no rows.

## Columns

- \`feast\`: the calendar day.
- \`name_el\`: the name as written there (usually genitive).
- \`phrase_el\`: the words around it, to tell namesakes apart.
- \`status\`: a heuristic comparison with \`saints.el.json\`, then with the saint.gr entries of
  the same day (\`saint-gr-backlog.csv\` and the hand-checked \`saint-gr-map.json\`).
  - \`same date+name\`: a hagioi saint with a similar name is commemorated that day. Probably
    already present.
  - \`saint.gr: linked\`: saint.gr has a similar name that day, linked to a hagioi saint. Probably
    present, but a group entry is linked for its first-named saint, so companions may not be.
  - \`saint.gr: not added\`: saint.gr has a similar name that day, checked by hand and not added
    (see \`docs/roadmap.md\`). Only worth another look if this site says more, e.g. a place.
  - \`same name, other date\`: the name exists in hagioi on another date. Usually someone else.
  - \`new\`: neither hagioi nor saint.gr's list for that day has this name.
  - \`theotokos (check by hand)\`: a whole sentence about the Theotokos; belongs on the
    \`theotokos\` entry if anywhere.
- \`hagioi_candidates\`: the \`id\`s behind the status (at most 3 for "other date").
- \`saint_gr_ids\`: the saint.gr entries behind a \`saint.gr:\` status.
- \`url\`: the day's page.

## Counts

| Status | Rows |
|---|---|
${[...counts].sort((a, b) => b[1] - a[1]).map(([s, n]) => `| ${s} | ${n} |`).join("\n")}
| **total** | **${rows.length}** |
`);
console.log(`${rows.length} rows from ${days.size} days (${ids.length} articles)`, Object.fromEntries(counts));
