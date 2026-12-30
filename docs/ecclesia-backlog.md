# Saint backlog from the Church of Greece

`ecclesia-backlog.csv` lists the names on the daily pages of the
[synaxarion of the Church of Greece](https://www.ecclesiagreece.gr/ecclesiajoomla/index.php/el/alla/synaxaristes), crawled on
2026-12-30 (365 days). It is a list of candidates to check, not data to
import: don't copy the site's texts. Refresh it with `npm run backlog:ecclesia`.

## How rough it is

The site has no page or id per saint, only one paragraph per day, mostly in the genitive. The
script cuts names out of it by rule, so some rows are wrong, aren't people, or repeat a person,
and some names are missed. Read the day's page before acting on a row. Movable feasts are not
covered, only the fixed calendar days.
September 24 is missing: the site's link for that day opens an unrelated page. Days that are
only a feast of the Lord have no rows.

## Columns

- `feast`: the calendar day.
- `name_el`: the name as written there (usually genitive).
- `phrase_el`: the words around it, to tell namesakes apart.
- `status`: a heuristic comparison with `saints.el.json`, then with the saint.gr entries of
  the same day (`saint-gr-backlog.csv` and the hand-checked `saint-gr-map.json`).
  - `same date+name`: a hagioi saint with a similar name is commemorated that day. Probably
    already present.
  - `saint.gr: linked`: saint.gr has a similar name that day, linked to a hagioi saint. Probably
    present, but a group entry is linked for its first-named saint, so companions may not be.
  - `saint.gr: not added`: saint.gr has a similar name that day, checked by hand and not added
    (see `docs/roadmap.md`). Only worth another look if this site says more, e.g. a place.
  - `same name, other date`: the name exists in hagioi on another date. Usually someone else.
  - `new`: neither hagioi nor saint.gr's list for that day has this name.
  - `theotokos (check by hand)`: a whole sentence about the Theotokos; belongs on the
    `theotokos` entry if anywhere.
- `hagioi_candidates`: the `id`s behind the status (at most 3 for "other date").
- `saint_gr_ids`: the saint.gr entries behind a `saint.gr:` status.
- `url`: the day's page.

## Counts

| Status | Rows |
|---|---|
| same date+name | 1988 |
| saint.gr: not added | 849 |
| same name, other date | 410 |
| saint.gr: linked | 302 |
| new | 262 |
| theotokos (check by hand) | 21 |
| **total** | **3832** |
