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
- **Not measured:** the cost of real Google Maps markers. Thousands of `AdvancedMarkerElement`s (DOM elements) plus the clusterer may well cost more than the data. This needs a test with a real key, e.g. locally with `vercel dev`.

## Deferred / to come back to

- **Saints with no known place.** Skipped for now; they need either a researched location or a way to list saints without a marker.
- **Movable feasts not relative to Pascha.** 57 backlog entries use saint.gr's "special calculation" (e.g. Sunday before Nativity, Sunday after the Exaltation); the app only supports `paschaOffset`.
- **165 "same date+name" rows.** Probably already in hagioi but not confirmed; resolve when working through the backlog.
- **Discrepancies found while mapping** (hagioi may be wrong, needs checking against sources):
  - `euthymius-of-tarnovo`: feast January 4 in hagioi, January 20 on saint.gr.
  - `conon-of-iconium`: hagioi places him in Iconium; saint.gr's Conon the Gardener is from Nazareth, martyred in Pamphylia.
  - `thomas-of-mount-athos`: vague entry on July 7; saint.gr has Thomas of Maleon that day. Check which saint is meant.
- **Icon images licensing.** Still unvetted (see `AGENTS.md`); grows with every saint added.

## Open questions from the icon/relics rule

- **Secondary dates** (decided, built in Phase 2). Icon feasts and relic translations usually have their own date (e.g. St. Nicholas: December 6, translation of relics to Bari: May 9), but the calendar/date filter only knows the saint's main `feastDay`. Decision: a separate list of extra dates on the saint, not tied to a location, e.g. `"otherFeasts": [{ "label": "Translation of relics to Bari", "feastDay": "May 9" }]` (or `paschaOffset` for movable ones), with Greek labels in `saints.el.json`. The date filter and calendar match these alongside the main date. Trade-off accepted: the link between a date and its place is only in the wording of the labels.
- **Marker descriptions** (direction decided, not planned). A location can carry its own short text (e.g. the story of an icon), stored on the location itself: an optional `description` next to `label`, shown when that marker is opened. Open detail: in `saints.el.json` locations are plain label strings, so a location with a description would need an object there, e.g. `{ "label": "...", "description": "..." }`.

## Phase 2

- **Location kinds + map setting** (done). Locations have an optional `kind` (`"relics"`, `"icon"`; missing = a place from the saint's life), checked by the validator. A "Show on the map" setting in the Feast Days panel hides any kind; the choice is remembered in the viewer's browser. A selected saint's markers are always shown, so the setting only reduces clutter and never hides information. Existing data: 64 locations that are only about relics were tagged `relics` and one (St. Fanourios's icon on Rhodes) `icon`; mixed ones like "Monastery and relics" stay places from the saint's life.
- **Secondary dates** (done). `otherFeasts` on a saint (see `AGENTS.md`), matched by the date filter and calendar and listed in the info window. Two real examples so far: the translations of the relics of St. Gregory the Theologian (January 19) and St. John Chrysostom (January 27).
- Rest to discuss.
