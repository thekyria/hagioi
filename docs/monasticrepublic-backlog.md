# Saint backlog from monasticrepublic.com

`monasticrepublic-backlog.csv` lists every commemoration on the daily pages of
[Monastic Republic's synaxarion](https://www.monasticrepublic.com/synaxaristis) (in Greek), read for 2028. It is a
list of candidates for `public/data/saints.json`, not data to import.

**Only names, dates and links are collected.** The site's [terms of use](https://www.monasticrepublic.com/oroi-xrisis)
forbid copying or reusing its content without written permission, so don't copy its lives,
images or audio, and write bios from other sources.

To refresh it, run `npm run backlog:monasticrepublic` (see the comment at the top of
`scripts/monasticrepublic-backlog.mjs`).

## Columns

- `monasticrepublic_id` / `url`: the entry's path under `/synaxaristis/`.
- `feast`: the date it is listed on. The site has no movable feasts.
- `category`, `status`, `hagioi_candidates`: as in `saint-gr-backlog.md`, including that the
  statuses other than `mapped` and `new (checked)` are only a name-and-date guess.
- `saint_gr_candidates`: ids of saint.gr rows on the same day with the same first name. Check
  them in `saint-gr-map.json`: the entry may already be covered, or already skipped.

## monasticrepublic-map.json

Hand-checked links, in the same form as `saint-gr-map.json`:
`{ "<month>/<slug>": "<hagioi id>" }`, an array of ids, or `null` for checked and not in hagioi.

## Counts

| Status | Entries |
|---|---|
| mapped | 0 |
| new (checked) | 0 |
| new | 116 |
| same name, other date | 74 |
| same date+name | 885 |
| **total** | **1075** |

| Category | Entries |
|---|---|
| Saint | 1005 |
| Theotokos / icon | 21 |
| Relics / translation | 19 |
| Synaxis | 11 |
| Feast of the Lord | 9 |
| Commemoration (other) | 9 |
| Liturgical day | 1 |

41 `new` entries have no saint.gr candidate either.
