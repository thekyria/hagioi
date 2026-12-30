# Saint backlog from synaxarion.gr

`synaxarion-backlog.csv` lists every commemoration on the daily calendar of
[synaxarion.gr](https://www.synaxarion.gr/gr/sxcalendar.aspx) (Μέγας Συναξαριστής), crawled on
2026-12-30. It is a backlog of candidates for `public/data/saints.json`, not data
to import: don't copy synaxarion.gr's texts or images.

To refresh it, run `npm run backlog:synaxarion`.

Columns, statuses and categories are the same as in [saint-gr-backlog.md](saint-gr-backlog.md),
with `synaxarion_id` for the id. Differences:

- Links checked by hand go in `synaxarion-map.json` (same format as `saint-gr-map.json`).
  An entry that isn't there only has a heuristic status, even if the saint was added from saint.gr.
- Movable feasts are the entries whose own page gives no feast day. The page doesn't say what
  the date depends on: within 70 days of Pascha 2026 it is read as `Pascha+N`, otherwise as
  `movable: <weekday> (<date> in 2026)`. Check the rule before using either.
- The 2026 crawl found no movable feast outside that season, and Sunday feasts tied to a fixed date
  (e.g. the Sunday of the Forefathers) may be missing from the list.
- There is no February 29 page for 2026, so saints of that day are only listed if the site
  shows them under another date.

## Counts

| Status | Entries |
|---|---|
| mapped | 0 |
| new (checked) | 0 |
| new | 800 |
| same name, other date | 1005 |
| same date+name | 2567 |
| **total** | **4372** |

| Category | Entries |
|---|---|
| Saint | 3962 |
| Theotokos / icon | 199 |
| Relics / translation | 108 |
| Commemoration (other) | 32 |
| Synaxis | 28 |
| Liturgical day | 26 |
| Feast of the Lord | 17 |
