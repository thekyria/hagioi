# Saint backlog from saint.gr

`saint-gr-backlog.csv` lists every commemoration on the daily calendar pages of
[saint.gr](https://www.saint.gr/) (Ορθόδοξος Συναξαριστής), crawled on 2026-12-22. It is a
backlog of candidates for `public/data/saints.json`, not data to import as-is: names are in
Greek as saint.gr writes them, and bios/locations still need to be researched from sources we
are allowed to use (don't copy saint.gr's texts or icons).

To refresh it, run `npm run backlog:saint-gr` (see the comment at the top of
`scripts/saint-gr-backlog.mjs`).

## Columns

- `saint_gr_id` / `url`: the saint's page on saint.gr.
- `name_el`: name as listed on saint.gr (some entries group several saints).
- `feast`: the fixed date(s) the entry appears on the saint.gr calendar, or `Pascha+N` /
  `Pascha-N` for Pascha-relative feasts. Feb 29 saints show up under Feb 28 (2026 isn't a
  leap year).
- `pascha_offset`: the same offset as a number, ready for the `paschaOffset` field. It was read
  from each entry's own saint.gr page, but only for entries whose 2026 date could be a movable
  one (Sundays, Triodion/Pentecostarion Saturdays, Holy and Bright Weeks, Ascension, etc.).
  Other entries are assumed fixed. Movable feasts that aren't Pascha-relative say
  `movable: <rule>` in `feast`, mostly "Sunday between Dec 11-17"-style rules (e.g. the
  Sunday of the Forefathers or local synaxes), which the app doesn't support yet. A few rare
  rules are left in saint.gr's Greek wording.
- `category`: rough keyword guess: Saint, Liturgical day (e.g. Sunday of the Prodigal Son),
  Theotokos / icon, Feast of the Lord, Synaxis, Relics / translation, Commemoration (other).
- `status`: whether the entry is already in hagioi.
  - `mapped`: yes, checked by hand and recorded in `saint-gr-map.json` (see below).
  - `new (checked)`: no, checked by hand (a `null` in `saint-gr-map.json`). Usually a saint
    who shares a name and a day with a hagioi saint but is someone else.

  The other statuses are a heuristic comparison with `saints.el.json` (Greek first name,
  ignoring accents, titles and declension endings):
  - `new`: no saint in hagioi shares the first name. Theotokos / icon entries are always
    `new` until linked by hand (they belong on the `theotokos` entry).
  - `same name, other date`: a hagioi saint shares the first name but on a different date.
    Usually a different saint, sometimes the same one under another calendar.
  - `same date+name`: a hagioi saint with the same first name is commemorated on the same day
    (or the same Pascha offset), counting its `otherFeasts` (second commemorations, relics; not
    icons). Probably already present, but not always (e.g. two Sylvesters on Jan 2). On the same
    day names are also compared by rough sound, so spelling variants match: names saint.gr writes
    in Latin letters (Cuthbert / Κουθβέρτος), one vowel apart (Σαρβάτος / Σερβάτιος), and number
    words (Σαράντα / Τεσσαράκοντα). This also matches some different saints with similar names
    (Φωτεινός / Φωτεινή).
- `hagioi_candidates`: for `mapped`, the hagioi `id`(s) the entry maps to; otherwise the `id`s
  that triggered the status (for "other date", the top 3 by shared name words).

The heuristic statuses are approximate in both directions, so still do the duplicate check
described in `CLAUDE.md` before adding anything.

## saint-gr-map.json

`saint-gr-map.json` links saint.gr ids to the hagioi saints that cover them:
`{ "<saint.gr id>": "<hagioi id>" }`, or an array of ids when one saint.gr entry is covered by
several hagioi saints (e.g. Sts. Peter and Paul). It only holds links someone has checked, and
`npm run validate` makes sure every hagioi id in it exists. Add an entry whenever a saint from
the backlog is added to hagioi, or an existing saint is found to match one.

- Several saint.gr ids may map to the same saint: a translation of relics or a feast of an
  icon is an extra location on the saint, not a separate saint (see AGENTS.md).
- `"<saint.gr id>": null` records that the entry was checked and is not in hagioi, so the
  heuristic doesn't keep flagging it. Replace the `null` with the id once the saint is added.
- A group entry (e.g. "St. X and those with him") maps to the hagioi saint for its first-named
  saint, even if the companions aren't separate entries in hagioi.

## Counts

| Status | Entries |
|---|---|
| mapped | 1902 |
| new (checked) | 236 |
| new | 897 |
| same name, other date | 1385 |
| same date+name | 11 |
| **total** | **4431** |

| Category | Entries |
|---|---|
| Saint | 3715 |
| Theotokos / icon | 438 |
| Relics / translation | 127 |
| Synaxis | 73 |
| Liturgical day | 34 |
| Commemoration (other) | 25 |
| Feast of the Lord | 19 |

189 entries are movable feasts.
