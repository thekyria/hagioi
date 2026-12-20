#!/usr/bin/env node
// Duplicate check before adding a saint: lists the saints already in hagioi that
// might be the same person, by name (English or Greek, any spelling, on any
// date) and by feast day.
//
//   npm run find-saint -- 4022              a saint.gr id from docs/saint-gr-backlog.csv
//   npm run find-saint -- Acacius "Βαρβάρα"  a name, in Latin or Greek letters
//   npm run find-saint -- "May 14"          everyone commemorated on a day
//
// Names are compared through a rough phonetic key (Greek transliterated, then
// b/v, c/k, ph/f, e/i ... folded and the declension ending dropped), so
// "Acacius", "Akakios" and "Ακάκιος" meet, as do "Barbara" and "Βαρβάρα".
// Rare words weigh more than common ones ("Constantinople", "of"). It's a
// search aid, not a verdict: it misses names that differ more than that (John /
// Ioannis, Theodore / Feodor), so look at the same-day list too.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");
const saints = JSON.parse(read("public/data/saints.json"));
const el = JSON.parse(read("public/data/saints.el.json"));
const grMap = JSON.parse(read("docs/saint-gr-map.json"));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
    "September", "October", "November", "December"];

// ------------------------------------------------------------------ names

const GREEK = [
    ["ου", "u"], ["αι", "e"], ["ει", "i"], ["οι", "i"], ["υι", "i"], ["αυ", "av"], ["ευ", "ev"],
    ["μπ", "b"], ["ντ", "d"], ["γκ", "g"], ["γγ", "ng"], ["α", "a"], ["β", "v"], ["γ", "g"],
    ["δ", "d"], ["ε", "e"], ["ζ", "z"], ["η", "i"], ["θ", "th"], ["ι", "i"], ["κ", "k"],
    ["λ", "l"], ["μ", "m"], ["ν", "n"], ["ξ", "x"], ["ο", "o"], ["π", "p"], ["ρ", "r"],
    ["σ", "s"], ["τ", "t"], ["υ", "i"], ["φ", "f"], ["χ", "ch"], ["ψ", "ps"], ["ω", "o"],
];

// Lowercase, no accents, Greek letters transliterated.
function latin(text) {
    let s = text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replaceAll("ς", "σ");
    for (const [g, l] of GREEK) s = s.replaceAll(g, l);
    return s;
}

// Titles and filler words, in either language (after latin()).
const STOP = new Set(latin(`st sts saint saints holy the of and with his her their at in from on
    to by a an apostle apostles prophet martyr martyrs new venerable great righteous blessed
    companions others elder father mother
    αγιος αγια αγιοι αγιες οσιος οσια οσιοι οσιες ο η οι του τησ των τον την και εκ εξ απο
    στη στην στο στον εν συν αυτω αυτου αυτων μαρτυσ μαρτυρασ μαρτυρεσ νεομαρτυσ νεομαρτυρασ
    νεομαρτυρεσ ιερομαρτυσ ιερομαρτυρασ οσιομαρτυσ οσιομαρτυρασ μεγαλομαρτυσ αποστολοσ
    προφητησ δικαιοσ δικαια νεοσ μνημη συναξη συναξισ ανακομιδη λειψανων λειψανου λειψανα
    αγιου αγιασ αγιων οσιου οσιασ οσιων δικαιου ιερων ιερου ιερασ τιμιων τιμιου τιμιασ ευρεσισ
    ευρεση μεταθεση μετακομιδη καταθεσισ καταθεση νεομαρτυρα μεγαλομαρτυρα ιερομαρτυρα
    παρθενομαρτυροσ παρθενομαρτυσ`).split(/\s+/));

// Words that name the same person: "Παναγία" is the Theotokos (but Παναγής and
// Παναγιώτης are men's names).
const SAME = { panagia: "tiotok", panagias: "tiotok", panagian: "tiotok" };

// Phonetic key of one word: "Akakios", "Acacius", "Ακάκιος" -> "akak".
function key(word) {
    let s = word.replace(/ph/g, "f").replace(/[ck]h/g, "k").replace(/h/g, "").replace(/c/g, "k")
        .replace(/q/g, "k").replace(/x/g, "ks").replace(/j/g, "i").replace(/y/g, "i")
        .replace(/b/g, "v").replace(/w/g, "v").replace(/ou|oo/g, "u").replace(/ae|ee|ei|e/g, "i")
        .replace(/(.)\1+/g, "$1");
    const ending = s.match(/(ios|ius|ias|os|us|as|is|a|i|o|u)$/);
    if (ending && s.length - ending[0].length >= 3) s = s.slice(0, -ending[0].length);
    return s;
}

const keys = (text) => [...new Set(latin(text).split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w)).map((w) => SAME[w] ?? key(w)))];

// ------------------------------------------------------------------ dates

const fixedDate = (label) => {
    const m = /^([A-Za-z]+) (\d{1,2})$/.exec((label ?? "").trim());
    if (!m) return null;
    const month = MONTHS.findIndex((n) => n.startsWith(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()));
    return month < 0 ? null : `${MONTHS[month]} ${Number(m[2])}`;
};

// Every date a saint is commemorated on: "May 14", "pascha+14", or a label.
function datesOf(s) {
    const out = [];
    for (const f of [s, ...(s.otherFeasts ?? [])]) {
        if (Number.isInteger(f.paschaOffset)) out.push(`pascha${f.paschaOffset >= 0 ? "+" : ""}${f.paschaOffset}`);
        else if (f.nextWeekday) out.push(`${f.nextWeekday.weekday} on or after ${f.nextWeekday.onOrAfter}`);
        else out.push(fixedDate(f.feastDay) ?? f.feastDay);
    }
    return out;
}

// ------------------------------------------------------------------ index

const linked = {}; // hagioi id -> saint.gr ids linked to it
for (const [gr, id] of Object.entries(grMap)) {
    for (const i of [id].flat()) if (i) (linked[i] ??= []).push(gr);
}

const index = saints.map((s) => ({
    s,
    keys: new Set([...keys(s.name), ...keys(el[s.id]?.name ?? "")]),
    dates: datesOf(s),
}));
const df = new Map();
for (const { keys: ks } of index) for (const k of ks) df.set(k, (df.get(k) ?? 0) + 1);
const weight = (k) => Math.log((index.length + 1) / ((df.get(k) ?? 0) + 1));

// The saint.gr backlog, for looking up an id.
function backlog() {
    const rows = [];
    const lines = read("docs/saint-gr-backlog.csv").trim().split("\n");
    const head = parseCsvLine(lines[0]);
    for (const line of lines.slice(1)) rows.push(Object.fromEntries(parseCsvLine(line).map((v, i) => [head[i], v])));
    return rows;
}
function parseCsvLine(line) {
    const out = [];
    let cur = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quoted) {
            if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
            else if (c === '"') quoted = false;
            else cur += c;
        } else if (c === '"') quoted = true;
        else if (c === ",") { out.push(cur); cur = ""; }
        else cur += c;
    }
    out.push(cur);
    return out;
}

// ------------------------------------------------------------------ search

const describe = (s) => {
    const places = s.locations.map((l) => l.label.split(" — ").pop()).slice(0, 3).join("; ");
    const gr = linked[s.id] ? `  [saint.gr ${linked[s.id].join(", ")}]` : "";
    const dates = [...new Set(datesOf(s))];
    const shown = dates.slice(0, 4).join(", ") + (dates.length > 4 ? ` (+${dates.length - 4} more)` : "");
    return `${s.id} | ${s.name} | ${el[s.id]?.name ?? "?"} | ${shown} | ${places}${gr}`;
};

function byName(text, date) {
    const q = keys(text);
    const total = q.reduce((sum, k) => sum + weight(k), 0) || 1;
    return index
        .map((e) => {
            const shared = q.filter((k) => e.keys.has(k));
            return { e, shared, score: shared.reduce((sum, k) => sum + weight(k), 0) / total };
        })
        .filter((r) => r.shared.length)
        .sort((a, b) => b.score - a.score || (b.e.dates.includes(date) ? 1 : 0) - (a.e.dates.includes(date) ? 1 : 0))
        .slice(0, 8);
}

const byDate = (date) => index.filter((e) => e.dates.includes(date));

function report(label, text, date) {
    console.log(`\n== ${label}`);
    const hits = byName(text, date);
    console.log(hits.length ? "Similar names:" : "Similar names: none");
    for (const { e, shared, score } of hits) {
        const same = date && e.dates.includes(date) ? "  << same day" : "";
        console.log(`  ${score.toFixed(2)}  ${describe(e.s)}  (${shared.join(" ")})${same}`);
    }
    if (date) {
        const day = byDate(date);
        console.log(`Also on ${date} (${day.length}):`);
        for (const e of day) console.log(`        ${describe(e.s)}`);
    }
}

const args = process.argv.slice(2);
if (!args.length) {
    console.error('Usage: npm run find-saint -- <saint.gr id | name | "Month day"> ...');
    process.exit(1);
}
let rows = null;
for (const arg of args) {
    if (/^\d+$/.test(arg)) {
        rows ??= backlog();
        const row = rows.find((r) => r.saint_gr_id === arg);
        if (!row) { console.log(`\n== ${arg}: not in docs/saint-gr-backlog.csv`); continue; }
        const date = row.pascha_offset !== "" ? `pascha${Number(row.pascha_offset) >= 0 ? "+" : ""}${row.pascha_offset}`
            : fixedDate(row.feast) ?? row.feast;
        const known = arg in grMap ? (grMap[arg] === null ? "checked, not in hagioi" : `linked to ${[grMap[arg]].flat().join(", ")}`) : row.status;
        report(`saint.gr ${arg}: ${row.name_el} (${row.feast}) — ${known}`, row.name_el, date);
    } else if (fixedDate(arg)) {
        const date = fixedDate(arg);
        console.log(`\n== ${date}`);
        for (const e of byDate(date)) console.log(`  ${describe(e.s)}`);
    } else {
        report(arg, arg, null);
    }
}
