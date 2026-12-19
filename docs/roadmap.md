# Roadmap: all saints from saint.gr

Goal: every saint commemorated in [saint.gr](https://www.saint.gr/)'s calendar is on the map. The candidate list is `docs/saint-gr-backlog.csv` (see `docs/saint-gr-backlog.md` for how it's built); entries already covered are linked in `docs/saint-gr-map.json`.

## Decisions

1. **Scope:** "all saints" means all entries in saint.gr's calendar, nothing wider for now.
2. **Icons:** a feast of an icon is grouped with the saint it depicts, as an extra location (coordinates + label) on that saint. Icons of the Theotokos go on the `theotokos` entry. Rule in `AGENTS.md`.
3. **Relic translations:** same as icons — an extra location on the existing saint.
4. **Saints with no known place:** skipped for now (see "Deferred").

## Phase 1: groundwork (done)

- `docs/saint-gr-map.json` links 770 saint.gr entries to existing hagioi saints (checked by hand, conservative: uncertain matches were left out so they stay visible in the backlog).
- Backlog after mapping (4431 entries): 770 mapped, 1656 new, 1840 same name on another date, 165 same name and date but not confirmed.
- `npm run validate` now also checks: alphabetical order, real fixed dates, Greek name prefixes, and that `saint-gr-map.json` points at existing ids.
- Load measurement (below).

## Load measurement (Phase 1)

Emulated Pixel 5 on a "slow 4G" profile (150 ms RTT, 1.6 Mbit/s), CPU throttled 1× and 4×, Google Maps stubbed out (no API key in the test setup), clusterer disabled. Median of 3 runs, time from navigation until the app finished setting up markers. "3.5×" is the current data duplicated to ~4900 saints, roughly the size if all of saint.gr is added.

| Data | Lang | gzip download | Ready (1× CPU) | Ready (4× CPU) | of which app work after download (4×) |
|---|---|---|---|---|---|
| current (1411 saints) | en | 182 KB | 1.8 s | 2.0 s | 0.16 s |
| current | el | 182 + 202 KB | 3.0 s | 3.2 s | 0.21 s |
| 3.5× | en | 682 KB | 4.3 s | 4.8 s | 0.50 s |
| 3.5× | el | 682 + 723 KB | 8.2 s | 8.9 s | 0.70 s |

Takeaways (with the caveats below):

- Download dominates; parsing and the app's own processing stay under a second even at 3.5× on a slow CPU.
- Greek is slower partly because `loadSaints()` fetches `saints.el.json` only after `saints.json` has arrived; fetching both in parallel is a cheap win.
- Bios are most of the bytes but only needed when a saint is opened, so splitting them out (or per-saint files) is the bigger lever if size becomes a problem. That's a design change worth discussing, not doing by default.
- **Not measured here:** the cost of real Google Maps markers. Measured later, see "Real-map check at scale" in Phase 2: it was the bigger cost.

## Deferred / to come back to

- **Saints with no known place.** Skipped for now; they need either a researched location or a way to list saints without a marker.
- **Conditional movable rules.** A few feasts depend on where Pascha falls (St. Mark: April 25, or Bright Tuesday if that is before Pascha; the Pantanassa of Mystras; the Sunday after Nativity). Not supported yet; see Phase 3, step 3.
- **4 "same date+name" rows** left after the step 4 triage (Sisoes, Athenogenes, Adrian, Joseph of Velon): saint.gr gives no life to compare with, so it isn't clear whether they are the hagioi saint of that day.
- **Icon images licensing.** Still unvetted (see `AGENTS.md`); grows with every saint added.

## Open questions from the icon/relics rule

- **Secondary dates** (decided, built in Phase 2). Icon feasts and relic translations usually have their own date (e.g. St. Nicholas: December 6, translation of relics to Bari: May 9), but the calendar/date filter only knows the saint's main `feastDay`. Decision: a separate list of extra dates on the saint, not tied to a location, e.g. `"otherFeasts": [{ "label": "Translation of relics to Bari", "feastDay": "May 9" }]` (or `paschaOffset` for movable ones), with Greek labels in `saints.el.json`. The date filter and calendar match these alongside the main date. Trade-off accepted: the link between a date and its place is only in the wording of the labels. (Revisited in Phase 3: a date can now point to its location, see the Theotokos prototype.)
- **Marker descriptions** (direction decided, not planned). A location can carry its own short text (e.g. the story of an icon), stored on the location itself: an optional `description` next to `label`, shown when that marker is opened. Open detail: in `saints.el.json` locations are plain label strings, so a location with a description would need an object there, e.g. `{ "label": "...", "description": "..." }`.

## Phase 2

- **Location kinds + map setting** (done). Locations have an optional `kind` (`"relics"`, `"icon"`; missing = a place from the saint's life), checked by the validator. A "Show on the map" setting in the Feast Days panel hides any kind; the choice is remembered in the viewer's browser. A selected saint's markers are always shown, so the setting only reduces clutter and never hides information. Existing data: 64 locations that are only about relics were tagged `relics` and one (St. Fanourios's icon on Rhodes) `icon`; mixed ones like "Monastery and relics" stay places from the saint's life.
- **Secondary dates** (done). `otherFeasts` on a saint (see `AGENTS.md`), matched by the date filter and calendar and listed in the info window. Two real examples so far: the translations of the relics of St. Gregory the Theologian (January 19) and St. John Chrysostom (January 27).
- **Greek data downloads in parallel** (done). `loadSaints()` now requests `saints.el.json` together with `saints.json` instead of after it.
- **Mapping discrepancies** (done, checked against OCA, Wikipedia and Greek sources):
  - `euthymius-of-tarnovo`: feast moved from January 4 to January 20.
  - `conon-of-iconium` is now `conon-the-gardener`: born in Nazareth, martyred at Magydos (Mandona) in Pamphylia; the Iconium location was wrong.
  - `thomas-of-mount-athos` is now `thomas-of-maleon`, the 10th-century hermit of Mount Maleas in Laconia (some Slavonic lives put his Mount Maleon on Athos, which likely caused the mix-up).
- **Pilot: relics of existing saints** (done, for review). 14 saints got their relic translation as a secondary date, and 9 a new `relics` location where the relics went somewhere not already on the map. Two main dates were wrong in the same way, showing the translation instead of the main feast: `theodore-stratelates` (now February 8, translation June 8) and `job-of-moscow` (now June 19, translation April 5). saint.gr links added for all of them.
- **Real-map check at scale** (done). Real Google Maps (development mode, no key) in headless Chromium, emulated Pixel 5 with CPU throttled 4×, data on localhost (so no download time), median of 3 runs. "Ready" is from navigation until the markers are set up; "longest task" is the longest stretch the page can't respond to input.

  | Data | Lang | Ready | Longest task | Hide relics | Change date range | Pan, frame p95 |
  |---|---|---|---|---|---|---|
  | current, before | en | 3.3 s | 2.3 s | 0.4 s | 0.9 s | 50 ms |
  | 3.5×, before | en | 14.0 s | 13.1 s | 2.5–2.9 s | 7.2 s | 83 ms |
  | current, after | en | 2.5 s | 1.5 s | 0.4–0.6 s | 1.7 s (noisy; Greek 0.8 s) | 33 ms |
  | 3.5×, after | en | 5.7 s | 4.7 s | 2.0–2.2 s | 4.3–4.8 s | 83 ms |

  "Before" is the map as it was: each marker had two Google `PinElement`s (default and selected) and was put on the map before clustering; together that was over half of the start-up time. "After" uses one lightweight pin per marker (a cloned SVG, styled by CSS classes for the dimmed and selected states) and only puts a marker on the map once it's known whether it's clustered. Greek is similar (ready in 2.8 s and 5.6 s). What's left at 3.5×, from a profile: the clusterer re-rendering all cluster markers whenever the set of clustered markers changes (date range, kinds), and placing thousands of markers at start-up. Acceptable for now; if it bites, options are reusing cluster marker elements, only creating markers inside the viewport, or a lighter marker type. The test scripts were throwaway and are not in the repo.

## Content process

How saints get added from the backlog, as agreed for the pilot (adjust after reviewing it):

- **Sources.** saint.gr defines what to add and its date. Facts (places, what happened, when) are checked against at least one other source (OCA lives, Wikipedia, or a Greek synaxarion). Bios are written fresh, never copied from saint.gr or other sites.
- **Coordinates** are the most error-prone part: reuse an existing location's exact coordinates for the same place (so markers group), and say "near ..." in the label when only the area is known.
- **Batches.** One PR per kind of change (e.g. relics, icons), listing what was changed and anything uncertain. After the pilot the author decided not to review every entry, so each fact must be checked against a second source before it's added, and anything that can't be confirmed is left out rather than guessed.
- **Order.** Relics (and next, icons) of saints already in hagioi first, since they only add dates and locations; new saints after that.
- **Duplicate check:** `npm run find-saint -- <saint.gr id>` for every candidate, reading both the name matches (all dates) and the same-day list. Tested on the 1,182 saint.gr rows linked by hand: the right saint is among the name matches for 96.5% of them (first for 86%), and the same-day list catches all but one of the rest (a relics row whose date is conditional).
- **Every batch:** `npm run validate` passes, saint.gr ids go into `docs/saint-gr-map.json`, and the backlog is regenerated (`npm run backlog:saint-gr -- --offline` with the cache) so its statuses stay current.
- **Main vs. secondary date.** When saint.gr has both, the saint's main feast is their repose/martyrdom (or the date the Church chiefly keeps); translations, findings and icon feasts are `otherFeasts`.
- **Russian saints** (decided). Use saint.gr's convention, the Menaion day (e.g. St. Seraphim of Sarov on January 2), not the civil date in the Russian Old Calendar (January 15, 13 days later). Sources often write both, e.g. "2 (15) January": the first is the one to use. The same goes for other Old Calendar churches (e.g. Georgia).

## Phase 3

Agreed scope, in this order:

1. **Remaining relics** (~110 backlog rows): translations and findings of relics of saints already in hagioi.
2. **Icon feasts** (~440 rows). The Theotokos alone would get hundreds of locations, so first a quick prototype of how her info window and markers behave with that many.
3. **Movable feasts not relative to Pascha** (57 rows): a new rule type next to `paschaOffset`.
4. **Triage** of the 161 unconfirmed matches and the ~1829 "same name, other date" rows (many are probably secondary feasts of saints already here).

Done so far:

- **Lighter map markers**, after the real-map check (see Phase 2).
- **Remaining relics, step 1** (done). 64 of the 107 open "Relics / translation" rows were for saints already in hagioi: 61 secondary dates on 58 saints, 8 new `relics` locations (Prague, Rome, Vyshgorod, Heraklion, and Constantinople for four saints), and Lelić relabelled as St. Nikolai's birthplace and relics. Each date was checked against Wikipedia's "Eastern Orthodox liturgics" day pages as the second source. Four main dates were wrong and are fixed (checked the same way): Boris and Gleb (May 2, the translation, now July 24), Argyri (April 30, the uncovering of her relics, now April 5), Barsanuphius of Kazan (October 11, now April 11) and Gury of Kazan (December 4, now December 5). Four rows were already the saint's main date and only got their saint.gr link (two for Lazarus, one each for Hilarion of Moglena and James of Borovichi).
  - The 43 rows left: relics of saints not in hagioi yet (they go with the saint when it's added), movable dates (step 3), feasts of several saints or of the Cross, and a few unclear ones: whether hagioi's Phocas is the bishop of Sinope, which St. Eudokia is meant on August 4, and the two Theodores of Mytilene (`theodore-of-mytilene` and `theodore-byzantios` may be the same martyr, while St. Theodore Hatzis isn't in hagioi; for the triage step).
- **Theotokos prototype** (icon feasts, step 2). Tested with a synthetic file that puts all ~440 icon rows on the `theotokos` entry (borrowed coordinates). With the code as it was, selecting her lit up over 300 pins and listed all 430 dates in the info window, a calendar day listed all 441 place names under her, and the date filter lit up all her markers. Changes:
  - **`otherFeasts[].location`** (optional index into `locations`). This reverses the Phase 2 decision that secondary dates aren't tied to a place: with hundreds of icons, the calendar and date filter need to know which marker a date belongs to. Dates without it still apply to the whole saint, so existing data is unchanged.
  - Calendar and date filter: a tied date gets its own row and highlights only its marker.
  - Info window: the date tied to the clicked place is shown first ("Feast at this place"); more than 5 other dates collapse into "N other commemorations".
  - Map: when a selection has 25 or more markers, they stay in clusters (clusters holding one turn red) and the map doesn't zoom out to fit them all.
  - Calendar: a saint is listed once per day. When several of their feasts that day are tied to different places (48 of her icons share September 8), the row folds them into a list, with a link that shows all their places on the map; the day's count is of saints, not feasts. The date filter groups them the same way (one row per saint, "N feasts in this range").
- **Theotokos icon feasts** (step 2, real data). 227 of the 438 "Theotokos / icon" rows are now on the `theotokos` entry: 188 new `icon` locations carrying 222 dated icon feasts (each tied to its location), the Nativity (September 8) and Annunciation (March 25) tied to her existing places, the Entry into the Temple (November 21) and the Synaxis (December 26) as untied dates, and the Dormition row linked as her main feast.
  - Second source for each place: an OpenStreetMap feature (via Nominatim) named after the icon, or after the church or monastery saint.gr names, in the area saint.gr gives. Where that name doesn't carry the icon's name (the Athonite monasteries, Kechrovouni, the Iveron chapel, the Vladimir and Feodorovskaya icons), a Wikipedia article confirms the icon is there; Russian icons were checked against their OCA life. Matches were checked by hand: 11 were wrong (a hospital, a hotel, a road, places in another region) and were dropped. A few places are only as precise as a village or town (e.g. Menetes, Zervati, Kozelshchyna, Tambov); their labels name only the town.
  - Labels: "Icon of the Theotokos Tsambika — Archangelos, Rhodes" / "Εικόνα της Παναγίας Τσαμπίκας — Αρχάγγελος, Ρόδος"; the Greek date labels are saint.gr's titles. Icons of one place share a location (three at Hilandar).
  - Dates follow saint.gr, including the Russian icons. Eight rows that the backlog listed as fixed dates (March 27, April 20 in 2026) turned out to be movable (Pascha −16 and +8) once their own pages were fetched; they use `paschaOffset`.
  - Left out (211 rows, still "new" in the backlog): 104 whose place OpenStreetMap doesn't confirm, 51 with no usable place (generic icons such as "Joy of All Who Sorrow", icons whose present location is unknown or disputed, e.g. Vilna, Kiev-Bratsk, Albazin), 11 wrong matches, 3 icons not confirmed at their place (Tavriotissa, Thalassomachousa, Orfani: Wikipedia says the last was moved to Kythira), 27 Constantinople church dedications and miracles ("εγκαίνια", "εν τοις …"), 6 movable dates not relative to Pascha (step 3), 4 forefeasts, St. Anne (not an icon), and the Robe, the Belt and the Protection (4 rows: relics and an event rather than icons; open: whether they become `relics` locations at Blachernae and Vatopedi).
- **Movable feasts not relative to Pascha** (step 3). New rule `nextWeekday: { weekday, onOrAfter }` (the first such weekday on or after a date), usable for a main feast and in `otherFeasts`; covers all of saint.gr's "Sunday/Saturday between …" rows. February 29 feasts are now shown on February 28 in non-leap years. Data added (second source: Greek and English Wikipedia):
  - St. Spyridon's four litanies in Corfu, tied to his Corfu location: Palm Sunday (plague of 1629), Holy Saturday (failed harvest of 1533), August 11 (siege of 1716) and the first Sunday of November (plague of 1673).
  - The Sunday before the Exaltation (synaxis of the hierarch martyrs of Asia Minor, canonized 1992) on Chrysostomos of Smyrna, Gregorios of Kydonies, Ambrosios of Moschonisia, Procopios of Iconium and Euthymios of Zela.
  - Linked the February 29 rows of John Cassian and Arsenius of Rostov (hagioi keeps him on February 28, the Menaion day; saint.gr's February 29 differs only in leap years).
  - Left (53 of the 57 rows): mostly synaxes of local saints and saints not in hagioi yet (they go with the new-saint phase); 5 Theotokos icons whose place still needs checking (Koutsouriotissa, Megalomata and Prekla on Skiathos, Vourliotissa, Nafpaktiotissa); the relics of St. Theoktiste (unconfirmed), and of St. Gregory of Assos and the finding of St. Demetrius' icon (not checked yet); Emmelia, Nonna and Anthousa (no second source yet); St. Barbara's miracle on Lefkada (needs a new location); the Sundays of the Forefathers and before Nativity (liturgical days, not saints); and the conditional rules above (St. Mark, the Pantanassa of Mystras, the Sunday after Nativity; also the translation of St. Athanasius' relics on Bright Wednesday, unconfirmed). St. Spyridon's November 12 row wasn't fetched and is still open.
  - For the triage step, found while checking: Greek Wikipedia dates Gregorios of Kydonies' martyrdom to October 3, 1922 (hagioi: September 3) and Procopios of Iconium's to April 20 (hagioi: April 29); Chrysostomos of Smyrna's main date is his death (September 9) although his feast is the Sunday; and `athanasios-the-great`'s main date is May 2 (the translation), while his main Orthodox feast is January 18.
- **Triage, step 4 (first part).** `saint-gr-map.json` can now record a checked non-match: `null` means "checked by hand, not in hagioi", shown as `new (checked)` in the backlog. The "same date+name" rows (163) are triaged:
  - 154 are other saints who share a first name and a day with a hagioi saint (plus two Athanasii on January 18, Athanasios the Great's new date) (e.g. Anthony of Novgorod vs. Anthony the Great, the Kiev Caves fathers vs. their namesakes); recorded as `null`. Where the hagioi saint was already linked to another saint.gr entry that day, the row was taken as someone else; where that was doubtful the pages were read (Irene with Leonidas, Cornelius of Paleostrov, Isaiah and Pelagia are other saints).
  - Linked: John of Zedazeni (4012: John and his disciples, the Thirteen Syrian Fathers), Luke of Mytilene (75), Theodore of Mytilene (2384, Theodore Byzantios, hanged in Mytilene in 1795; OCA), Nicholas of Sofia (1624, "Great Martyr" on May 17 in OCA too), Ignatios of Mount Athos (1426) and Romanus of Caesarea (3036, the deacon of hagioi's bio).
  - Fixed: Ignatios was linked to 4385, an iconoclast-era martyr from Kios (now `null`). The bios of Luke and Theodore of Mytilene were wrong (a "shoemaker of Mytilene", "falsely accused") and are rewritten from saint.gr's life and a second source (OCA, johnsanidopoulos.com).
  - 4 left open (see Deferred).
- **Date fixes** (from step 3's list):
  - `athanasios-the-great`: main feast January 18 (saint.gr, OCA), May 2 (translation of his relics, OCA) as a secondary date. saint.gr moves the May 2 feast when it falls before Pascha; not supported, so it stays on May 2. `cyril-of-alexandria` gets January 18 (commemorated with Athanasios; OCA) as a secondary date.
  - The five hierarch martyrs of Asia Minor: their main feast is now the Sunday before the Exaltation, the only day the Church of Greece keeps them (Holy Synod 1993). Their previous fixed dates (unsourced, and two contradicted by Greek Wikipedia) are dropped. (Euthymios of Zela was changed again in the second part below: saint.gr also keeps him on May 29, his martyrdom.)
- **Triage, step 4 (second part).** Of the "same name, other date" rows, the 155 that share a second name word with a hagioi saint (e.g. "Thomais *of Lesbos*") are triaged; second source: Wikipedia's "Eastern Orthodox liturgics" day pages, plus the saints' own Wikipedia pages.
  - 72 are other saints (e.g. Philip I of Moscow vs. Philip the Apostle, Theodotus the bishop vs. Theodotus the innkeeper of Ancyra): `null`. Three rows that became "same date+name" after the date changes below are also checked (two `null`, 3871 linked to the Hieromartyrs of Cherson).
  - Linked with the same date: Thomais of Lesbos, Vasilko of Rostov, St. Mark (saint.gr's conditional rule isn't supported, so he stays on April 25).
  - Linked, with a secondary date added: John the Theologian (May 8, the holy dust from his tomb, at Ephesus), the Conception of John the Baptist (September 23), Gerasimos of Kefalonia (August 16, repose), the glorifications of Hermogenes (May 12), Innocent of Alaska (October 6), Tikhon (October 9) and Simeon of Verkhoturye (December 18), Raphael, Nicholas and Irene (Bright Tuesday, their feast at the monastery on Lesvos; Greek Wikipedia), the Sunday before the Exaltation on Euthymios of Zela, and "second commemoration" for Anna the Prophetess (August 28), Symeon the New Theologian (October 12), Ammoun (December 7), Barbarus (May 15) and Neophytos the Recluse (April 12), where the sources list both days without saying why.
  - Main date moved to saint.gr's, where Wikipedia lists both days (following the rule to keep saint.gr's convention; the Slavic or other day is dropped): Martin the Confessor (April 13), Dionysios of Olympus (January 23), Anastasius of Sinai (April 21), the Nine of Cyzicus (April 28), Isidora (May 1), Athanasia of Aegina (April 18), Ephraim of Antioch (March 7), Peter of Alexandria (November 24), Theophan the Recluse (January 6; the Russian Church keeps January 10 because of Theophany), Joseph the Hesychast (August 16, his feast; he reposed on August 15).
  - Main date fixed, where hagioi's day wasn't on Wikipedia and saint.gr's was: Julian of Emesa (February 6), Anastasia of Serbia (June 21), Modestus of Jerusalem (December 16; December 18 is the doubtful Modestus I), Hypatius of Rufinianae (June 17; March 31 is Hypatius of Gangra), Nikitas of Nisyros (June 21), Panagis Basias (June 7), Michael Paknanas (July 9), Paul of Xeropotamou (July 28), Barnabas of Gethsemane (February 17), Kallinikos of Edessa (August 8).
  - Rewritten from saint.gr's life and a second source, because the entry described someone else: Angelis of Constantinople (now September 1, martyred 1680; saint.gr's December 3 row, linked to him before, is Angelos the doctor of Argos, martyred on Chios, now `null`), Nektarios of Vryoula (a monk of St. Anne's Skete martyred in his home town in 1820, July 11; hagioi had a 20th-century parish priest), Euthymios of Zela (born on Lesbos, bishop of Zela, died in prison in Amasya on May 29, 1921; hagioi had "Pontic", "fall of Smyrna in 1922"), Kallinikos of Edessa (bio only).
  - Kept hagioi's date and linked, where saint.gr's day isn't confirmed: Euthymius the New (October 15), Isaac the Syrian (January 28; saint.gr: September 28), Procopius of Vyatka (December 21), Alban (June 22).
  - 40 left open: no life on saint.gr to compare with, or no second source (e.g. the Kiev Caves synaxes, Donatus on Lefkada, Andrew Rublev on January 29).
  - Found while checking: four doubtful entries, resolved in the cleanup below.
  - The other ~1630 "same name, other date" rows share only a first name and go with the new-saint phase, where the duplicate check covers them.
- **Cleanup of doubtful entries** (from the two triage parts; second sources: Wikipedia's liturgics day pages and saint pages):
  - Removed `theodore-byzantios` (February 28, Constantinople): no source gives such a Theodore; it is a misdated copy of Theodore of Mytilene ("the Byzantine"), already in hagioi.
  - Removed `sava-of-vatopedi` ("a Serbian prince", January 12): a duplicate of `sava-of-serbia` (Wikipedia's liturgics page also lists St. Sava on January 12). His time at Vatopedi is now a location on `sava-of-serbia`. saint.gr's Sabbas of Vatopedi (June 15, October 11) is another saint, a 14th-century fool-for-Christ, for the new-saint phase.
  - Removed `leontios-of-arcadia` ("an Arcadian villager martyred in the eighteenth century", June 18): no such martyr found. The nearest saint.gr entry, St. Leontios of Vlacherna in Arcadia (Bright Wednesday), was an ascetic, not a martyr, and has no second source yet (`null`, for the new-saint phase).
  - Rewritten `michael-mauroudis`: he was a new martyr from Agrafa, put to death in Thessaloniki in 1544 or 1547 (saint.gr, Wikipedia March 10 and 21), not an 18th-century martyr of Smyrna. Main date March 21 (his martyrdom), and Bright Thursday, the day saint.gr gives for his feast, as a secondary date (only saint.gr gives it).
  - Rewritten the bio of `savvas-the-new-of-kalymnos` (born 1862, monk at St. Anne's Skete, reposed on Kalymnos in 1947 or 1948: Wikipedia and saint.gr disagree on the year). saint.gr's row for him is movable (Pascha −14 in 2026, apparently because April 7 fell in Holy Week); linked, and he stays on April 7.
- **Russian dates** moved to the Menaion day (see Content process). 21 saints changed, each checked against saint.gr or a Russian calendar source (azbyka.ru, OCA):
  - on saint.gr, now with their saint.gr link: Seraphim of Sarov (January 2, plus the uncovering of his relics on July 19 as a secondary date), Thaddeus of Tver, Victor of Glazov, Seraphim of Vyritsa, Peter of Krutitsy, Andronik of Perm;
  - not on saint.gr: Alexis Mechev, Hilarion (Troitsky), Lavrentiy of Chernigov, Veniamin of Petrograd, Kuksha of Odessa, Amphilochius of Pochaev, the Royal Martyrs, Joseph of Volokolamsk, Cyril of Kazan, Agathangel of Yaroslavl, Elizabeth the New Martyr, Seraphim (Sobolev), Grigol Peradze;
  - two were on neither date and are now on the Menaion day: Ephraim of Selenginsk (August 26, now August 23) and Anatoly the Younger of Optina (August 2, now July 30).
  - `john-popov-of-vyatka` was renamed `victor-of-glazov`: the entry has always been St. Victor (Ostrovidov) of Glazov.
  - Left as they were: Sebastian of Karaganda stays on April 6, the Russian Church's day, although saint.gr lists him on April 19 (the civil date); Andronik of Perm follows saint.gr (June 6), while one Russian source gives June 7; Alexander Schmorell (July 13) because no source says which calendar ROCOR's date is in; Arseny of Serpukhov (June 27) because no source for his day was found. Other modern Russian saints were checked and already on the Menaion day (e.g. Nikon of Optina, Macarius of Vyazma, Metrophanes of Astrakhan). Older saints weren't checked one by one; only those whose date is 13 days off a matching saint.gr entry were.

## Phase 4: new saints

- **Pilot** (25 saints, to measure effort and errors before going wider). Candidates: backlog rows still "new" that have a life on saint.gr and a line on the same day, with the same year, in Wikipedia's "Eastern Orthodox liturgics" day pages; only those with a clear place.
  - Added: Jordan of Trebizond, Stamatius, John and Nicholas of Spetses, Christos the Gardener, Parthenius III of Constantinople, George of Sofia at Adrianople, Gavrielia (Papagiannis), Theonas of Thessaloniki, Panagiotes of Jerusalem, Demos of Smyrna, the Martyrs of Kvatakhevi, Tunom the Emir, George of Cyprus, Doukas of Mytilene, Argyrus of Thessaloniki, Glyceria of Novgorod, the Monk-martyrs of Iviron, Mitros of Tripolitsa, John Nannos of Smyrna, Constantine the Former Hagarene, the New Hieromartyrs of Crete, Stamatius of Volos, Eustathius of Thessalonica, David Komnenos and his sons, John III Vatatzes, Hadji-Georgis the Athonite.
  - Sources: saint.gr's life, plus the Wikipedia day-page line and, where there is one, the saint's own Wikipedia article (Parthenius, Gavrielia, Eustathius, David, Vatatzes, Kvatakhevi) or footnote; Doukas' place from johnsanidopoulos.com. Bios state only what both sources say, so where the second source is just a calendar line the bio is short (e.g. Argyrus, Glyceria, Demos). Richer bios would need a fuller second source per saint, which is the slowest step.
  - Left out: places or relics only saint.gr gives (Theonas' relics at St. Anastasia, George of Cyprus' relics in Nicosia, Vatatzes' at Magnesia, the birthplaces of Argyrus and Constantine).
  - Skipped, no second source for the place: John of Shumen (4022), John Triantaphyllides (391), James of Kastoria and his disciples (2866; saint.gr says Adrianople), Parthenios (3426), Peter at Temisi (8), Auxentios (3708). Nicholas Karamanos (3137) is listed by saint.gr on December 6 as a relics row, while he was martyred on March 19; skipped until it's clear which day to use.
  - Yield: of 33 candidates screened, 25 were added, 1 was already in hagioi and 7 were skipped.
- **Errors found during the pilot** (all in earlier work, fixed):
  - Ten saint.gr rows had been recorded as not in hagioi (`null`) or left "new" although the saint was there, under another date or spelling: Job of Pochaev, Constantine Brâncoveanu, Basil of Mangazeya, Ferapont of Belozersk, Irenaeus of Sirmium, Theodora of Vasta, John the Tailor of Thassos, Abraham of Bulgaria, Tamar of Georgia, and the Thirteen Martyrs of Kantara. The part-1 triage had compared each row only with the hagioi saints on the same day. They are now linked; three main dates moved to saint.gr's (Basil of Mangazeya March 22, Irenaeus of Sirmium August 23, Theodora of Vasta September 11), two got a "second commemoration" (Job of Pochaev May 6, Constantine Brâncoveanu May 21), and John the Tailor of Thassos was rewritten (December 20, beheaded in Constantinople in 1652). Lesson: the duplicate check has to search names (English and Greek, all dates), not only the day.
  - The backlog's name match stems "Παναγία" like "Παναγιώτης", so adding Panagiotes of Jerusalem put 130 Theotokos icon rows on him. Theotokos/icon rows no longer get a name guess (they stay "new" until linked by hand); this also drops 7 earlier false guesses.
  - Six rows that the new saints' names now match were checked and are other saints (`null`): Theonas, Symeon and Pherbinus; Dimis and Protion; Jordan the Wonderworker; Panagiotes of Caesarea; St. Jerusalem; Christos of Preveza.
  - Errors in the pilot entries themselves can only show up in a later check; none are known.
