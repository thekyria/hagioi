// Rough comparison of Greek saint names, shared by the backlog scripts.

// Lowercase, strip accents, final sigma -> sigma, punctuation -> spaces.
export function norm(s) {
    return s.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replaceAll("ς", "σ")
        .replace(/[^\p{L}\p{N}_\s]/gu, " ");
}

export const words = (s) => s.split(/\s+/).filter(Boolean);

// Titles and filler words ignored when comparing names.
const PREFIX = new Set(words(norm(`Άγιος Αγία Άγιοι Αγίες Όσιος Οσία Όσιοι Οσίες Οσιομάρτυς
    Οσιομάρτυρας Ιερομάρτυς Ιερομάρτυρας Μεγαλομάρτυς Μεγαλομάρτυρας Νεομάρτυς Νεομάρτυρας Μάρτυς
    Μάρτυρας Προφήτης Απόστολος Απόστολοι Ευαγγελιστής Δίκαιος Δίκαιοι Οσιοπαρθενομάρτυς
    Παρθενομάρτυς Ισαπόστολος Ισαπόστολοι Πρεσβυτέρα Υπεραγία Αγίων Αγίου Αγίας Οσίου Οσίας Οσίων
    Ανακομιδή Σύναξις Σύναξη Μνήμη Ιερών Λειψάνων Λειψάνου Τιμίας Κάρας και ο η οι του της των
    Ένδοξος Πανεύφημος Μάρτυρες Ιερομάρτυρες Νεομάρτυρες Ιεράρχης Ευσεβής Βασιλεύς Κυρίου ημών
    Εύρεσις Εύρεση Μετακομιδή Μετάθεση Μετάθεσις Κατάθεσις Κατάθεση Ανάμνηση Ιερού Ιερά Τιμίων
    Τιμίου Τίμιας Τιμίας Αγίας Δικαίου Δικαίων Θεοπατόρων Προφήτη Προφήτου Προφήτιδα Αποστόλου
    Ιερομάρτυρα Ιερομάρτυρος Οσιομάρτυρος Νεομάρτυρα Νεομάρτυρος Πρωτομάρτυρα Μεγαλομάρτυρα
    Πρωτόκλητου πατρός Θαύματος Θαύμα Οσιομάρτυρες Παρθενομάρτυρες Μεγαλομάρτυρες`)));

// Number words, so that "Σαράντα" and "Τεσσαράκοντα" (forty) give the same token: a tens word,
// optionally followed by a unit ("Σαράντα Πέντε", or one word: "Εικοσιέξι"), becomes "45".
const TENS = { εικοσι: 20, τριαντα: 30, τριακοντα: 30, σαραντα: 40, τεσσαρακοντα: 40,
    τεσσερακοντα: 40, πενηντα: 50, πεντηκοντα: 50, εξηντα: 60, εξηκοντα: 60, εβδομηντα: 70,
    εβδομηκοντα: 70, ογδοντα: 80, ογδοηκοντα: 80, ενενηντα: 90, ενενηκοντα: 90 };
const UNITS = { ενα: 1, ενοσ: 1, δυο: 2, τρεισ: 3, τρια: 3, τεσσερισ: 4, τεσσαρεσ: 4, τεσσερα: 4,
    τεσσαρα: 4, πεντε: 5, εξι: 6, επτα: 7, εφτα: 7, οκτω: 8, οχτω: 8, εννεα: 9, εννια: 9 };
const RE_COMPOUND = new RegExp(`^(${Object.keys(TENS).join("|")})(${Object.keys(UNITS).join("|")})$`, "u");
const isNumber = (w) => /^\d+$/.test(w);

function mergeNumbers(ws) {
    const out = [];
    for (let i = 0; i < ws.length; i++) {
        const c = ws[i].match(RE_COMPOUND);
        if (c) out.push(String(TENS[c[1]] + UNITS[c[2]]));
        else if (ws[i] in TENS) {
            const unit = UNITS[ws[i + 1]];
            out.push(String(TENS[ws[i]] + (unit ?? 0)));
            if (unit) i++;
        } else out.push(ws[i]);
    }
    return out;
}

// Significant name words, unstemmed; the first one is usually the saint's own name.
export const nameWords = (name) => mergeNumbers(words(norm(name)))
    .filter((w) => !PREFIX.has(w) && (w.length > 2 || isNumber(w)));

// Crude stemming: drop the declension ending (Γρηγόριος/Γρηγορίου -> γρηγορ).
export const stem = (w) => (isNumber(w) ? w : w.slice(0, Math.max(3, Math.min(6, w.length - 2))));

const tokens = (name) => nameWords(name).map(stem);

// The words that name the saint: the first, plus the next one after a number
// ("Τριάντα Οκτώ Πατέρες" -> 38, πατερεσ).
export const primary = (ws) => (isNumber(ws[0] ?? "") ? ws.slice(0, 2) : ws.slice(0, 1));

// A rough sound key for spelling variants of the same name: saint.gr writes some names in
// Latin letters (Cuthbert / Κουθβέρτος) and spells others differently from hagioi
// (Βασιανός / Βασσιανός, Σαρβάτος / Σερβάτιος). Only used to compare names on the same day.
const LATIN_PAIRS = [["th", "θ"], ["ph", "φ"], ["ch", "χ"], ["sh", "σ"], ["ck", "κ"], ["ou", "υ"],
    ["oo", "υ"], ["ee", "ι"], ["c(?=[eiy])", "σ"]].map(([a, b]) => [new RegExp(a, "g"), b]);
const LATIN = { a: "α", b: "β", c: "κ", d: "δ", e: "ε", f: "φ", g: "γ", h: "", i: "ι", j: "ι",
    k: "κ", l: "λ", m: "μ", n: "ν", o: "ο", p: "π", q: "κ", r: "ρ", s: "σ", t: "τ", u: "υ",
    v: "β", w: "υ", x: "ξ", y: "ι", z: "ζ" };
const GREEK_PAIRS = [[/μπ/g, "β"], [/ντ/g, "δ"], [/γκ|γγ/g, "γ"], [/ου/g, "υ"], [/ει|οι/g, "ι"],
    [/αι/g, "ε"], [/η/g, "ι"], [/ω/g, "ο"], [/θ/g, "τ"], [/(\p{L})\1/gu, "$1"]];
const ENDING = /(ιοσ|ιυ|ιον|ιασ|ιεσ|ια|οσ|υσ|ισ|ασ|εσ|ον|α|ε|ι|ο|σ|ν)$/u;

// The key with and without its ending, since endings differ between spellings
// (Φίννιαν / Φιννιανός, Πλάτων / Πλάτωνας).
function sounds(w) {
    if (isNumber(w)) return [w];
    for (const [re, to] of LATIN_PAIRS) w = w.replace(re, to);
    w = [...w].map((ch) => LATIN[ch] ?? ch).join("");
    for (const [re, to] of GREEK_PAIRS) w = w.replace(re, to);
    return w.length > 3 ? [...new Set([w.replace(ENDING, ""), w])] : [w];
}

// One letter apart: one letter changed, added or dropped. Between two Greek spellings only a
// vowel may differ (Σαρβάτος / Σερβάτιος), so that Θεόδοτος, Θεόδωρος and Θεοδόσιος stay apart;
// a name saint.gr writes in Latin letters may differ in any letter (Kentigern / Κεντιγέρνος).
const VOWEL = /[αειου]/u;
function oneApart(a, b, anyLetter) {
    if (a.length < b.length) [a, b] = [b, a];
    if (a.length - b.length > 1) return false;
    let i = 0;
    while (i < b.length && a[i] === b[i]) i++;
    const ok = (ch) => anyLetter || VOWEL.test(ch);
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) && ok(a[i]) && ok(b[i]);
    return a.slice(i + 1) === b.slice(i) && ok(a[i]);
}

// Same name by sound: equal keys (3+ letters), or one letter apart (4+ letters).
export function soundsAlike(w, h) {
    if (isNumber(w) || isNumber(h)) return w === h;
    const latin = /[a-z]/.test(w) || /[a-z]/.test(h);
    return sounds(w).some((a) => sounds(h).some((b) => a.length >= 3
        && (a === b || (Math.min(a.length, b.length) >= 4 && oneApart(a, b, latin)))));
}
