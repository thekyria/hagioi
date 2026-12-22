
const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];
// The date filter has no year, so its day lists use non-leap month lengths; a
// February 29 feast is matched on February 28 there (and in non-leap years in
// the calendar).
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const NEARBY_RADIUS_KM = 100;
const EARTH_RADIUS_KM = 6371;

// Leading honorifics/titles that appear in `saint.name` (e.g. "Apostle Barnabas",
// "Holy Prophet Elijah"), longest/most-specific first so they're matched before
// their more generic substrings (e.g. "Apostle and Evangelist" before "Apostle").
// Used to sort saints by their given name rather than by this prefix.
const NAME_TITLE_PREFIXES = [
    "Apostle and Evangelist ",
    "Holy Prophet ",
    "Holy Royal Martyrs of ",
    "The Forty Martyrs of ",
    "The Ten Martyrs of ",
    "The Theotokos, ",
    "Apostle ",
    "Holy ",
    "Sts. ",
    "St. ",
    "The ",
    "Matushka ",
];

// Greek counterparts of NAME_TITLE_PREFIXES, used for the names in
// `saints.el.json` (same longest-first ordering rule).
const GREEK_NAME_TITLE_PREFIXES = [
    "Απόστολος και Ευαγγελιστής ",
    "Απόστολος ",
    "Προφήτης ",
    "Υπεραγία ",
    "Πρεσβυτέρα ",
    "Άγιοι ",
    "Αγίες ",
    "Άγιος ",
    "Αγία ",
];

const NAME_TITLE_PREFIXES_BY_LANGUAGE = {
    en: NAME_TITLE_PREFIXES,
    el: GREEK_NAME_TITLE_PREFIXES,
};

// What a location is (its optional `kind` in saints.json): a place from the
// saint's life (no `kind`), their relics, an icon of theirs, or a place from
// their life known only as a region (e.g. "Persia"), whose marker sits at the
// region's centre and is drawn as approximate. The map setting in the Feast
// Days panel can hide any of them; see getLocationKind().
const LOCATION_KINDS = [
    "life",
    "relics",
    "icon",
    "region",
];
// The viewer's map setting is stored as the kinds they hid, so a kind added
// later is shown by default. Older versions stored the kinds shown, under
// LEGACY_MAP_KINDS_STORAGE_KEY, when only the first three kinds existed.
const MAP_KINDS_STORAGE_KEY = 'hagioi.mapKindsHidden';
const LEGACY_MAP_KINDS_STORAGE_KEY = 'hagioi.mapKinds';
const LEGACY_LOCATION_KINDS = ['life', 'relics', 'icon'];

function getLocationKind(location) {
    return location.kind || 'life';
}

// The kinds of location shown on the map, as last chosen by this viewer (all
// of them by default). Stored only in this browser.
function loadShownLocationKinds() {
    try {
        let hidden = JSON.parse(localStorage.getItem(MAP_KINDS_STORAGE_KEY));
        if (!Array.isArray(hidden)) {
            const legacyShown = JSON.parse(localStorage.getItem(LEGACY_MAP_KINDS_STORAGE_KEY));
            if (Array.isArray(legacyShown)) {
                hidden = LEGACY_LOCATION_KINDS.filter((kind) => !legacyShown.includes(kind));
            }
        }
        if (Array.isArray(hidden)) {
            return new Set(LOCATION_KINDS.filter((kind) => !hidden.includes(kind)));
        }
    } catch {
        // unavailable or invalid storage: fall back to showing everything
    }
    return new Set(LOCATION_KINDS);
}

function saveShownLocationKinds(kinds) {
    try {
        const hidden = LOCATION_KINDS.filter((kind) => !kinds.has(kind));
        localStorage.setItem(MAP_KINDS_STORAGE_KEY, JSON.stringify(hidden));
        localStorage.removeItem(LEGACY_MAP_KINDS_STORAGE_KEY);
    } catch {
        // the choice just isn't remembered
    }
}

function getNameSortKey(name, prefixes = NAME_TITLE_PREFIXES) {
    const prefix = prefixes.find((candidate) => name.startsWith(candidate));
    return prefix ? name.slice(prefix.length) : name;
}

function toRadians(degrees) {
    return degrees * (Math.PI / 180);
}

function haversineDistanceKm(from, to) {
    const latDelta = toRadians(to.lat - from.lat);
    const lngDelta = toRadians(to.lng - from.lng);
    const fromLat = toRadians(from.lat);
    const toLat = toRadians(to.lat);
    const a = Math.sin(latDelta / 2) ** 2
        + Math.cos(fromLat) * Math.cos(toLat) * Math.sin(lngDelta / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_KM * c;
}

function formatApproxDistance(distanceKm) {
    if (distanceKm < 1) {
        return t('distance.underOne');
    }
    if (distanceKm < 10) {
        return t('distance.km', { km: Math.round(distanceKm) });
    }
    return t('distance.km', { km: Math.round(distanceKm / 5) * 5 });
}

function parseFeastDay(feastDay) {
    const [monthName, dayStr] = feastDay.split(' ');
    const month = MONTH_NAMES.indexOf(monthName);
    const day = parseInt(dayStr, 10);

    if (month < 0 || !Number.isInteger(day) || day < 1 || day > DAYS_IN_MONTH[month] + (month === 1 ? 1 : 0)) {
        return null;
    }

    return { month, day };
}

function dayCode(month, day) {
    return month * 100 + day;
}

// Orthodox Pascha for a year, as a Gregorian (civil) date. Uses Meeus' Julian
// computus, then shifts the Julian date by the calendars' gap (13 days in
// 1900-2099). Old- and New-calendar churches share this Pascha date.
function getOrthodoxPascha(year) {
    const a = year % 4;
    const b = year % 7;
    const c = year % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const julianMonth = Math.floor((d + e + 114) / 31); // 3 = March, 4 = April
    const julianDay = ((d + e + 114) % 31) + 1;
    const julianToGregorianDays = Math.floor(year / 100) - Math.floor(year / 400) - 2;
    return new Date(Date.UTC(year, julianMonth - 1, julianDay + julianToGregorianDays));
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Month/day of a movable feast in a given year. `rule` (a saint, a secondary
// feast or a calendar entry) has either `paschaOffset`, days after (negative:
// before) that year's Pascha, or `nextWeekday`, e.g. { weekday: "Sunday",
// onOrAfter: "November 1" } for the first Sunday of November.
function getMovableFeastDate(rule, year) {
    let date;
    if (rule.nextWeekday) {
        const { month, day } = parseFeastDay(rule.nextWeekday.onOrAfter);
        date = new Date(Date.UTC(year, month, day));
        const weekday = WEEKDAY_NAMES.indexOf(rule.nextWeekday.weekday);
        date.setUTCDate(date.getUTCDate() + ((weekday - date.getUTCDay() + 7) % 7));
    } else {
        date = getOrthodoxPascha(year);
        date.setUTCDate(date.getUTCDate() + rule.paschaOffset);
    }
    return { month: date.getUTCMonth(), day: date.getUTCDate() };
}

// Next occurrence (today or later) of a movable feast, with its year.
function getNextMovableFeast(rule, from = new Date()) {
    const fromCode = dayCode(from.getMonth(), from.getDate());
    let year = from.getFullYear();
    let feast = getMovableFeastDate(rule, year);
    if (dayCode(feast.month, feast.day) < fromCode) {
        year += 1;
        feast = getMovableFeastDate(rule, year);
    }
    return { ...feast, year };
}

function isMovableFeast(saint) {
    return Number.isInteger(saint.paschaOffset) || Boolean(saint.nextWeekday);
}

// The movable-date fields of a saint or secondary feast, to carry along with
// its calendar entries (undefined fields for a fixed feast).
function getMovableRule({ paschaOffset, nextWeekday }) {
    return { paschaOffset, nextWeekday };
}

function isLeapYear(year) {
    return new Date(year, 1, 29).getMonth() === 1;
}

function isInRange(fromCode, toCode, testCode) {
    if (fromCode <= toCode) {
        return testCode >= fromCode && testCode <= toCode;
    }
    // wraps around the Dec 31 -> Jan 1 boundary
    return testCode >= fromCode || testCode <= toCode;
}

function populateMonthSelect(select) {
    CURRENT_LOCALE.monthNames.forEach((name, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = name;
        select.appendChild(option);
    });
}

function populateDaySelect(select, month) {
    const daysInMonth = DAYS_IN_MONTH[month];
    const previousValue = Number(select.value) || 1;
    select.innerHTML = '';
    for (let day = 1; day <= daysInMonth; day++) {
        const option = document.createElement('option');
        option.value = day;
        option.textContent = day;
        select.appendChild(option);
    }
    select.value = Math.min(previousValue, daysInMonth);
}

function initSlidePanelToggle(toggleButtonId, panelId, { openLabel, closeLabel }) {
    const toggleButton = document.getElementById(toggleButtonId);
    const panel = document.getElementById(panelId);
    if (!toggleButton || !panel) {
        return null;
    }

    const setPanelState = (isOpen) => {
        panel.classList.toggle('is-open', isOpen);
        panel.setAttribute('aria-hidden', String(!isOpen));
        if (isOpen) {
            panel.removeAttribute('inert');
        } else {
            panel.setAttribute('inert', '');
        }
        toggleButton.setAttribute('aria-expanded', String(isOpen));
        toggleButton.setAttribute('aria-label', isOpen ? closeLabel : openLabel);
    };

    setPanelState(panel.classList.contains('is-open'));

    toggleButton.addEventListener('click', () => {
        const isOpen = !panel.classList.contains('is-open');
        setPanelState(isOpen);
    });

    return setPanelState;
}

function initPanelToggles() {
    initSlidePanelToggle('menu-toggle', 'saints-panel', {
        openLabel: t('menu.open'),
        closeLabel: t('menu.close'),
    });
}

// "About Hagioi" popup. Static content, so it's wired up on DOM ready
// (independently of the map) and stays usable even if Google Maps fails to load.
function initAboutModal() {
    const openButton = document.getElementById('about-open');
    const modal = document.getElementById('about-modal');
    if (!openButton || !modal) {
        return;
    }

    const closeButton = modal.querySelector('.saint-search-close');
    let lastFocusedElement = null;

    function openModal() {
        lastFocusedElement = document.activeElement;
        modal.hidden = false;
        openButton.setAttribute('aria-expanded', 'true');
        closeButton?.focus();
        document.addEventListener('keydown', handleKeydown);
    }

    function closeModal() {
        if (modal.hidden) {
            return;
        }
        modal.hidden = true;
        openButton.setAttribute('aria-expanded', 'false');
        document.removeEventListener('keydown', handleKeydown);
        if (lastFocusedElement instanceof HTMLElement && lastFocusedElement.isConnected) {
            lastFocusedElement.focus();
        }
    }

    function handleKeydown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeModal();
            return;
        }

        if (e.key !== 'Tab') {
            return;
        }

        const focusableElements = Array.from(
            modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ).filter((element) => !element.hasAttribute('disabled'));
        if (focusableElements.length === 0) {
            return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        if (e.shiftKey && document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
        } else if (!e.shiftKey && document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
        }
    }

    openButton.addEventListener('click', openModal);
    modal.querySelectorAll('[data-about-close]').forEach((el) => {
        el.addEventListener('click', closeModal);
    });
}

// Footer version: the site is deployed continuously, so the deployed git
// commit (short SHA, linked to the commit when available) acts as the version.
async function loadVersionInfo() {
    const versionElement = document.getElementById('footer-version');
    const separator = document.querySelector('.footer-version-separator');
    if (!versionElement) {
        return;
    }

    let info;
    try {
        const response = await fetch('/api/v1/version');
        if (!response.ok) {
            return;
        }
        info = await response.json();
    } catch {
        return;
    }

    if (!info || typeof info.shortCommit !== 'string' || info.shortCommit.length === 0) {
        return;
    }

    versionElement.textContent = t('footer.version');
    let commitNode;
    if (typeof info.commitUrl === 'string' && info.commitUrl.startsWith('https://')) {
        commitNode = document.createElement('a');
        commitNode.href = info.commitUrl;
        commitNode.target = '_blank';
        commitNode.rel = 'noopener noreferrer';
    } else {
        commitNode = document.createElement('span');
    }
    commitNode.className = 'footer-version-commit';
    commitNode.textContent = info.shortCommit;
    if (typeof info.commit === 'string') {
        commitNode.title = t('footer.commit', { commit: info.commit });
    }
    versionElement.appendChild(commitNode);

    if (typeof info.environment === 'string' && info.environment !== 'production') {
        versionElement.append(` (${info.environment})`);
    }

    versionElement.hidden = false;
    if (separator) {
        separator.hidden = false;
    }
}

// Loads saints.json and, for non-English languages, overlays the matching
// translations from `/data/saints.<lang>.json` (keyed by saint id; location
// labels are matched by index). Untranslated fields fall back to English.
// `sourceName`/`sourceFeastDay` keep the original English values for search
// and feast-date parsing.
async function loadSaints() {
    // Both files are requested at once, so a translation doesn't wait for the
    // English data to arrive first. A network error is turned into a failed
    // response here, so it isn't reported as unhandled while saints.json loads.
    const translationRequest = CURRENT_LANGUAGE !== DEFAULT_LANGUAGE
        ? fetch(`/data/saints.${CURRENT_LANGUAGE}.json`).catch((error) => ({ ok: false, error }))
        : null;
    const response = await fetch('/data/saints.json');
    const saints = await response.json();

    let translations = {};
    if (translationRequest) {
        try {
            const translationResponse = await translationRequest;
            if (translationResponse.ok) {
                translations = await translationResponse.json();
            } else {
                console.error(`Failed to load saint translations for "${CURRENT_LANGUAGE}".`, translationResponse.error ?? '');
            }
        } catch (error) {
            console.error(`Failed to load saint translations for "${CURRENT_LANGUAGE}".`, error);
        }
    }

    return saints.map((saint) => {
        const translation = translations[saint.id] || {};
        let feastDay;
        let movableFeastLabel;
        if (isMovableFeast(saint)) {
            const next = getNextMovableFeast(saint);
            movableFeastLabel = translation.feastDay || saint.feastDay;
            feastDay = t('feast.movable', {
                feast: movableFeastLabel,
                date: formatLocalizedMonthDay(next.month, next.day),
                year: next.year,
            });
        } else {
            const feast = parseFeastDay(saint.feastDay);
            feastDay = feast
                ? formatLocalizedMonthDay(feast.month, feast.day)
                : (translation.feastDay || saint.feastDay);
        }
        return {
            ...saint,
            name: translation.name || saint.name,
            title: translation.title || saint.title,
            bio: translation.bio || saint.bio,
            feastDay,
            // the movable feast's name without its next date, for the calendar,
            // which already shows the date
            movableFeastLabel,
            sourceName: saint.name,
            sourceFeastDay: saint.feastDay,
            locations: saint.locations.map((location, index) => ({
                ...location,
                label: translation.locations?.[index] || location.label,
            })),
            otherFeasts: (saint.otherFeasts || []).map((other, index) => {
                const label = translation.otherFeasts?.[index] || other.label;
                if (isMovableFeast(other)) {
                    const next = getNextMovableFeast(other);
                    return {
                        label,
                        location: other.location,
                        ...getMovableRule(other),
                        text: t('feast.movable', {
                            feast: label,
                            date: formatLocalizedMonthDay(next.month, next.day),
                            year: next.year,
                        }),
                    };
                }
                const feast = parseFeastDay(other.feastDay);
                return {
                    label,
                    location: other.location,
                    feast,
                    text: feast ? t('feast.other', { label, date: formatLocalizedMonthDay(feast.month, feast.day) }) : label,
                };
            }),
        };
    });
}

async function initMap() {
    const center = { lat: 31.77846303313139, lng: 35.22971821508876 }; // The Holy Sepulchre
    const { Map: GoogleMap, InfoWindow } = await google.maps.importLibrary("maps");
    const map = new GoogleMap(document.getElementById("map"), {
        zoom: 8,
        center: center,
        mapId: "c7635b66539b4115befcbad4",
        // Require two fingers to pan the map on touch devices, so a single-finger
        // swipe that starts over the map still scrolls the page instead of getting
        // trapped by the map.
        gestureHandling: "cooperative",
    });

    // Defensive fix: on some mobile browsers the map can initialize with a
    // stale/incorrect size (e.g. tiles render blank) if its container's size
    // changes shortly after load (viewport settling, orientation change,
    // toggling the collapsible saints panel, etc.). Nudging Google Maps with
    // a 'resize' event recalculates its internal size and repaints the tiles.
    let resizeTimeoutId;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeoutId);
        resizeTimeoutId = setTimeout(() => {
            const currentCenter = map.getCenter();
            google.maps.event.trigger(map, 'resize');
            if (currentCenter) {
                map.setCenter(currentCenter);
            }
        }, 150);
    });

    const saints = await loadSaints();
    const { AdvancedMarkerElement } = await google.maps.importLibrary("marker");
    const infoWindow = new InfoWindow();

    // Maps each AdvancedMarkerElement to its marker group, so the pin shown
    // on the map can be swapped between its default (grey) and active (navy,
    // enlarged) appearance without recreating markers.
    const groupByMarker = new Map();

    let activeMarkers = [];
    let activeInfoWindows = [];
    // marker whose shared-location picker is open; kept out of clusters so the
    // picker's info window stays anchored to something visible
    let pickerMarker = null;
    // marker the selected saint's info window is open on
    let anchorMarker = null;

    function clearSelection() {
        pickerMarker = null;
        anchorMarker = null;
        setActiveMarkers([]);
        activeInfoWindows.forEach((infoWin) => infoWin.close());
        activeInfoWindows = [];
        infoWindow.close();
    }

    function setActiveMarkers(markers) {
        activeMarkers.forEach((marker) => marker.content.classList.remove('marker-active'));
        activeMarkers = markers;
        activeMarkers.forEach((marker) => marker.content.classList.add('marker-active'));
        updateClustering();
        markActiveClusters();
    }

    // A selection with this many markers or more (the Theotokos with her
    // icons) is clustered like the rest, so the map doesn't fill up with
    // pins; clusters holding a selected marker are highlighted instead.
    const LARGE_SELECTION = 25;
    const isLargeSelection = () => activeMarkers.length >= LARGE_SELECTION;

    // Out-of-range (dimmed) markers are grouped into clusters so the map stays
    // readable when zoomed out; markers in the selected date range, selected
    // markers and the open location picker's marker always stay visible on
    // their own. If the vendored clusterer script didn't load, every marker is
    // simply shown, as before clustering existed.
    // Markers whose locations are all of a kind hidden by the map setting
    // (e.g. relics) are left off the map, unless they're selected.
    const clusterer = window.markerClusterer
        ? new markerClusterer.MarkerClusterer({
            map,
            renderer: { render: renderCluster },
        })
        : null;
    // markers placed on the map directly instead of through the clusterer
    const unclusteredMarkers = new Set();
    // markers currently handed to the clusterer
    const clusteredMarkers = new Set();
    let inRangeMarkers = null;
    const shownLocationKinds = loadShownLocationKinds();

    function renderCluster({ markers, position }) {
        const count = markers.reduce((sum, marker) => sum + groupByMarker.get(marker).placements.length, 0);
        const content = document.createElement('div');
        content.className = 'marker-cluster';
        content.classList.toggle('marker-cluster-active', markers.some((marker) => marker.content.classList.contains('marker-active')));
        content.textContent = count;
        return new AdvancedMarkerElement({
            position,
            content,
            title: t('map.cluster', { count }),
            // below the in-range pins, which matter more
            zIndex: 0,
        });
    }

    // The clusterer hides every marker it has removed (and any it rendered
    // alone last time), so put the unclustered ones back after each pass.
    function showUnclusteredMarkers() {
        unclusteredMarkers.forEach((marker) => {
            if (!marker.map) {
                marker.map = map;
            }
        });
    }

    // The clusterer only re-renders when its clusters change, so a new
    // selection restyles the existing cluster markers directly.
    function markActiveClusters() {
        if (!clusterer) {
            return;
        }
        clusterer.clusters.forEach((cluster) => {
            if (cluster.markers.length > 1 && cluster.marker?.content) {
                cluster.marker.content.classList.toggle('marker-cluster-active',
                    cluster.markers.some((marker) => marker.content.classList.contains('marker-active')));
            }
        });
    }

    if (clusterer) {
        google.maps.event.addListener(clusterer, 'clusteringend', showUnclusteredMarkers);
    }

    function isGroupKindShown(group) {
        return group.placements.some(({ location }) => shownLocationKinds.has(getLocationKind(location)));
    }

    // Puts each marker in one of three states: hidden (its kind is switched
    // off), clustered (out of the date range), or shown on its own.
    function updateClustering() {
        // markers kept out of clusters: the selection (only its info window's
        // marker, for a large one) and the open location picker's marker
        const selected = new Set(isLargeSelection() ? [anchorMarker] : activeMarkers);
        if (pickerMarker) {
            selected.add(pickerMarker);
        }
        // every selected marker is shown, even of a kind switched off
        const active = new Set(activeMarkers);

        const toCluster = [];
        const toRelease = [];
        const hidden = [];
        markerGroups.forEach((group) => {
            const { marker } = group;
            const isSelected = selected.has(marker);
            const isShown = isSelected || active.has(marker) || isGroupKindShown(group);
            const shouldCluster = Boolean(clusterer && inRangeMarkers) && isShown
                && !isSelected && !inRangeMarkers.has(marker);

            if (shouldCluster && !clusteredMarkers.has(marker)) {
                toCluster.push(marker);
                clusteredMarkers.add(marker);
            } else if (!shouldCluster && clusteredMarkers.has(marker)) {
                toRelease.push(marker);
                clusteredMarkers.delete(marker);
            }

            if (isShown && !shouldCluster) {
                unclusteredMarkers.add(marker);
            } else {
                unclusteredMarkers.delete(marker);
            }
            if (!isShown) {
                hidden.push(marker);
            }
        });

        if (toCluster.length > 0 || toRelease.length > 0) {
            clusterer.removeMarkers(toRelease, true);
            clusterer.addMarkers(toCluster, true);
            clusterer.render();
        }
        hidden.forEach((marker) => {
            if (marker.map) {
                marker.map = null;
            }
        });
        // render() does nothing until the map has a projection, so don't rely
        // on its 'clusteringend' event alone
        showUnclusteredMarkers();
    }

    infoWindow.addListener('closeclick', () => clearSelection());
    map.addListener('click', () => clearSelection());

    function createIconImage(saint) {
        const image = document.createElement('img');
        image.src = `assets/icons/${saint.icon}`;
        image.alt = t('saint.iconAlt', { name: saint.name });
        image.addEventListener('error', () => {
            image.src = 'assets/avatar-placeholder.svg';
        }, { once: true });
        return image;
    }

    const MAX_LISTED_OTHER_FEASTS = 5;

    function buildSaintInfoContent(saint, location, marker, placements, targetWindow) {
        const content = document.createElement('div');
        content.className = 'saint-info';

        if (placements) {
            const backLink = document.createElement('a');
            backLink.href = '#';
            backLink.className = 'location-picker-back';
            backLink.textContent = t('saint.backToList');
            content.appendChild(backLink);

            google.maps.event.addListenerOnce(targetWindow, 'domready', () => {
                backLink.addEventListener('click', (event) => {
                    event.preventDefault();
                    clearSelection();
                    openLocationPicker(placements, marker);
                });
            });
        }

        const title = document.createElement('h2');
        title.textContent = saint.name;

        const meta = document.createElement('p');
        meta.className = 'saint-meta';
        meta.textContent = t('saint.meta', { title: saint.title, feastDay: saint.feastDay });

        // Secondary feasts: those tied to this marker's place first (e.g. the
        // feast of the icon kept here), then the rest, folded away when there
        // are many (the Theotokos has hundreds).
        const isHere = ({ location: index }) => Number.isInteger(index) && saint.locations[index] === location;
        const feastsHere = saint.otherFeasts.filter(isHere);
        const feastsElsewhere = saint.otherFeasts.filter((other) => !isHere(other));
        const otherFeasts = [];
        if (feastsHere.length > 0) {
            const here = document.createElement('p');
            here.className = 'saint-meta saint-feast-here';
            here.textContent = t('saint.feastHere', { feasts: feastsHere.map(({ text }) => text).join('; ') });
            otherFeasts.push(here);
        }
        if (feastsElsewhere.length > MAX_LISTED_OTHER_FEASTS) {
            const details = document.createElement('details');
            details.className = 'saint-meta saint-other-feasts';
            const summary = document.createElement('summary');
            summary.textContent = t('saint.otherFeastsCount', { count: feastsElsewhere.length });
            const list = document.createElement('ul');
            feastsElsewhere.forEach(({ text }) => {
                const item = document.createElement('li');
                item.textContent = text;
                list.appendChild(item);
            });
            details.append(summary, list);
            otherFeasts.push(details);
        } else if (feastsElsewhere.length > 0) {
            const other = document.createElement('p');
            other.className = 'saint-meta';
            other.textContent = t('saint.otherFeasts', {
                feasts: feastsElsewhere.map(({ text }) => text).join('; '),
            });
            otherFeasts.push(other);
        }

        const locationLabel = document.createElement('p');
        locationLabel.className = 'saint-location';
        locationLabel.textContent = location.label;

        const bio = document.createElement('p');
        bio.textContent = saint.bio;

        content.append(
            createIconImage(saint),
            title,
            meta,
            ...otherFeasts,
            locationLabel,
            bio
        );

        return content;
    }

    // Selects a saint: highlights all of their markers, pops up a single info
    // window on the marker that was actually clicked (or the first one, if
    // none was specified), and zooms/pans the map to fit all of them.
    // `sourceMarker`/`sourcePlacements` let the info window keep a "back to
    // list" link when the clicked marker is shared with other saints.
    function selectSaint(saint, markers, sourceMarker = null, sourcePlacements = null) {
        clearSelection();
        const targetEntry = markers.find(({ marker }) => marker === sourceMarker) || markers[0];
        anchorMarker = targetEntry.marker;
        setActiveMarkers(markers.map(({ marker }) => marker));

        const infoWin = new InfoWindow();
        const placementsForBackLink = (targetEntry.marker === sourceMarker) ? sourcePlacements : null;
        infoWin.setContent(buildSaintInfoContent(saint, targetEntry.location, targetEntry.marker, placementsForBackLink, infoWin));
        infoWin.addListener('closeclick', () => clearSelection());
        infoWin.open(map, targetEntry.marker);
        activeInfoWindows = [infoWin];

        // Clicking one of many markers (e.g. one icon of the Theotokos) keeps
        // the view instead of zooming out to all of them.
        if (sourceMarker && isLargeSelection()) {
            return;
        }
        if (markers.length > 1) {
            const bounds = new google.maps.LatLngBounds();
            markers.forEach(({ location }) => bounds.extend({ lat: location.lat, lng: location.lng }));
            // Generous padding with extra bottom padding so fitted markers
            // aren't crammed against map edges, panel, or bottom controls/footer.
            map.fitBounds(bounds, { top: 100, right: 100, bottom: 240, left: 100 });
        } else {
            map.panTo({ lat: markers[0].location.lat, lng: markers[0].location.lng });
        }
    }

    function openLocationPicker(placements, marker) {
        const content = document.createElement('div');
        const list = document.createElement('ul');
        list.className = 'location-picker';

        placements.forEach(({ saint, location }, index) => {
            const item = document.createElement('li');
            item.dataset.index = index;
            item.tabIndex = 0;
            item.setAttribute('role', 'button');

            const image = createIconImage(saint);
            const text = document.createElement('div');

            const name = document.createElement('span');
            name.className = 'saint-list-name';
            name.textContent = saint.name;

            const label = document.createElement('span');
            label.className = 'saint-list-meta';
            label.textContent = location.label;

            text.append(name, label);
            item.append(image, text);
            list.appendChild(item);
        });

        google.maps.event.addListenerOnce(infoWindow, 'domready', () => {
            list.querySelectorAll('li').forEach((item) => {
                const activate = () => {
                    const placement = placements[Number(item.dataset.index)];
                    selectSaint(placement.saint, saintMarkersById.get(placement.saint.id), marker, placements);
                };

                item.addEventListener('click', activate);
                item.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        activate();
                    }
                });
            });
        });

        content.appendChild(list);
        pickerMarker = marker;
        updateClustering();
        infoWindow.setContent(content);
        infoWindow.open(map, marker);
    }

    const markerGroupsByKey = new Map();
    const markerGroups = [];

    saints
        .flatMap((saint) => saint.locations.map((location) => ({ saint, location })))
        .forEach((placement) => {
            const key = `${placement.location.lat},${placement.location.lng}`;
            let group = markerGroupsByKey.get(key);

            if (!group) {
                group = {
                    position: { lat: placement.location.lat, lng: placement.location.lng },
                    placements: [],
                };
                markerGroupsByKey.set(key, group);
                markerGroups.push(group);
            }

            group.placements.push(placement);
        });

    // Pins are plain DOM cloned from one template and styled in style.css
    // (.map-pin): unselected ones are a muted grey so they recede into the map,
    // selected ones (.marker-active) a larger crimson. This is much cheaper
    // than Google's PinElement when there are thousands of markers.
    const pinTemplate = document.createElement('div');
    pinTemplate.className = 'map-pin';
    pinTemplate.innerHTML = '<div class="map-pin-body"><svg viewBox="0 0 26 37" width="26" height="37" aria-hidden="true">'
        + '<path d="M13 .5C6.1.5.5 6 .5 12.9c0 9.3 12.5 23.4 12.5 23.4s12.5-14.1 12.5-23.4C25.5 6 19.9.5 13 .5z"/>'
        + '</svg><span class="map-pin-glyph"></span></div>';

    markerGroups.forEach((group) => {
        const pin = pinTemplate.cloneNode(true);
        // a spot known only as a region (its centre) is drawn as approximate
        if (group.placements.every(({ location }) => getLocationKind(location) === 'region')) {
            pin.classList.add('map-pin-region');
        }
        if (group.placements.length > 1) {
            pin.querySelector('.map-pin-glyph').textContent = String(group.placements.length);
        }

        // Not added to the map here: updateClustering() places each marker on
        // the map or in the clusterer once the date filter is applied.
        const marker = new AdvancedMarkerElement({
            title: group.placements.length === 1
                ? `${group.placements[0].saint.name} \u2014 ${group.placements[0].location.label}`
                : group.placements.map((placement) => placement.saint.name).join(', '),
            position: group.position,
            content: pin,
        });

        group.marker = marker;
        groupByMarker.set(marker, group);
    });

    // one entry per saint, with all of its markers and its parsed feast day
    // (for movable feasts, the date of their next occurrence)
    const entries = saints.map((saint) => {
        const markers = saint.locations.map((location) => {
            const group = markerGroupsByKey.get(`${location.lat},${location.lng}`);
            return {
                location,
                marker: group.marker,
                placements: group.placements,
            };
        });
        const feast = isMovableFeast(saint)
            ? getNextMovableFeast(saint)
            : parseFeastDay(saint.sourceFeastDay);
        // A secondary feast can be tied to one of the saint's locations (e.g.
        // an icon's feast to the icon's place); it then concerns only that
        // marker. Every other feast concerns the locations not tied to a
        // feast, so the Theotokos's main feast doesn't light up every icon.
        const linkedIndexes = new Set(saint.otherFeasts
            .map(({ location }) => location)
            .filter((index) => Number.isInteger(index) && markers[index]));
        const untiedMarkers = markers.filter((_, index) => !linkedIndexes.has(index));
        const generalMarkers = untiedMarkers.length > 0 ? untiedMarkers : markers;
        // every date the saint is commemorated on: the main feast first, then
        // any secondary ones (`otherFeasts`, e.g. a translation of relics)
        const feasts = [
            { feast, rule: getMovableRule(saint), other: null, markers: generalMarkers },
            ...saint.otherFeasts.map((other) => ({
                feast: isMovableFeast(other) ? getNextMovableFeast(other) : other.feast,
                rule: getMovableRule(other),
                other,
                markers: linkedIndexes.has(other.location) ? [markers[other.location]] : generalMarkers,
            })),
        ];
        return { saint, feast, feasts, markers };
    });

    const saintMarkersById = new Map(entries.map(({ saint, markers }) => [saint.id, markers]));

    markerGroups.forEach((group) => {
        const { marker } = group;

        marker.addListener('click', () => {
            if (group.placements.length === 1) {
                const [placement] = group.placements;
                selectSaint(placement.saint, saintMarkersById.get(placement.saint.id), marker);
                return;
            }

            clearSelection();
            openLocationPicker(group.placements, marker);
        });
    });

    const mapElement = document.getElementById('map');
    const saintsList = document.getElementById('saints-list');
    const fromMonthSelect = document.getElementById('from-month');
    const fromDaySelect = document.getElementById('from-day');
    const toMonthSelect = document.getElementById('to-month');
    const toDaySelect = document.getElementById('to-day');
    const feastCalendarOpenButton = document.getElementById('feast-calendar-open');
    const feastCalendarModal = document.getElementById('feast-calendar-modal');
    const calendarPrevMonthButton = document.getElementById('calendar-prev-month');
    const calendarNextMonthButton = document.getElementById('calendar-next-month');
    const calendarMonthLabel = document.getElementById('calendar-month-label');
    const calendarStatus = document.getElementById('calendar-status');
    const calendarGrid = document.getElementById('calendar-grid');
    const calendarResultsSummary = document.getElementById('calendar-results-summary');
    const calendarResultsList = document.getElementById('calendar-results-list');
    const nearbyDiscoverySection = document.getElementById('nearby-discovery');
    const nearbyFindButton = document.getElementById('nearby-find-button');
    const nearbyStatus = document.getElementById('nearby-status');
    const nearbyResults = document.getElementById('nearby-results');

    let isLocatingNearby = false;
    let userLocationMarker = null;
    let closeFeastCalendarModal = () => { };
    let closeDateFilterModal = () => { };

    if (mapElement) {
        mapElement.tabIndex = -1;
    }

    function applyFilter() {
        saintsList.innerHTML = '';
        const visibleMarkers = new Set();

        const fromCode = dayCode(Number(fromMonthSelect.value), Number(fromDaySelect.value));
        const toCode = dayCode(Number(toMonthSelect.value), Number(toDaySelect.value));
        // One row per saint: the first of its dates in range that isn't tied
        // to a place (main feast first), plus each date in range tied to a
        // different place (e.g. icons of the Theotokos), shown as a group.
        const isTied = ({ other }) => Number.isInteger(other?.location);
        const matchingRows = entries.map((entry) => {
            // a February 29 feast also counts for February 28, its date in
            // years without a leap day (the range has no year)
            const matches = entry.feasts.filter(({ feast }) => feast
                && (isInRange(fromCode, toCode, dayCode(feast.month, feast.day))
                    || (feast.month === 1 && feast.day === 29 && isInRange(fromCode, toCode, dayCode(1, 28)))));
            const general = matches.find((match) => !isTied(match));
            const seenLocations = new Set();
            const tied = matches.filter((match) => isTied(match)
                && !seenLocations.has(match.other.location) && seenLocations.add(match.other.location));
            return { saint: entry.saint, matches: [general, ...tied].filter(Boolean) };
        }).filter(({ matches }) => matches.length > 0);

        if (matchingRows.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'saint-search-empty';
            empty.textContent = t('filter.empty');
            saintsList.appendChild(empty);
        }

        const openOnMap = (saint, markers) => {
            selectSaint(saint, markers);
            closeDateFilterModal();
        };
        const makeActivatable = (element, activate) => {
            element.tabIndex = 0;
            element.setAttribute('role', 'button');
            element.addEventListener('click', activate);
            element.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activate();
                }
            });
        };
        const getMatchLabel = (saint, match) => (match.other ? match.other.text : saint.feastDay);

        matchingRows.forEach(({ saint, matches }) => {
            matches.forEach(({ markers }) => markers.forEach(({ marker }) => visibleMarkers.add(marker)));

            const nameSpan = document.createElement('span');
            nameSpan.className = 'saint-list-name';
            nameSpan.textContent = saint.name;
            const metaSpan = document.createElement('span');
            metaSpan.className = 'saint-list-meta';

            if (matches.length === 1) {
                const [match] = matches;
                const item = document.createElement('li');
                item.className = 'saint-search-result';
                metaSpan.textContent = `${saint.title} — ${getMatchLabel(saint, match)}`;
                item.append(nameSpan, metaSpan);
                makeActivatable(item, () => openOnMap(saint, match.markers));
                saintsList.appendChild(item);
                return;
            }

            // several dates tied to different places: a collapsible group
            // listing each, plus a button showing all their places at once
            const item = document.createElement('li');
            item.className = 'saint-search-group';
            const details = document.createElement('details');
            const summary = document.createElement('summary');
            metaSpan.textContent = `${saint.title} — ${t('filter.groupFeasts', { count: matches.length })}`;
            summary.append(nameSpan, metaSpan);

            const allMarkers = Array.from(new Map(matches
                .flatMap(({ markers }) => markers)
                .map((entry) => [entry.marker, entry])).values());
            const list = document.createElement('ul');
            list.className = 'saint-search-group-list';

            const showAll = document.createElement('button');
            showAll.type = 'button';
            showAll.className = 'calendar-result-show-all';
            showAll.textContent = t('calendar.groupShowAll', { count: allMarkers.length });
            showAll.addEventListener('click', () => openOnMap(saint, allMarkers));
            const showAllItem = document.createElement('li');
            showAllItem.appendChild(showAll);
            list.appendChild(showAllItem);

            matches.forEach((match) => {
                const feastLabel = getMatchLabel(saint, match);
                const locationLabels = getUniqueLocationLabels(match.markers);
                const subItem = document.createElement('li');
                subItem.className = 'saint-search-result';
                const feastSpan = document.createElement('span');
                feastSpan.className = 'saint-list-meta';
                feastSpan.textContent = feastLabel;
                const locationSpan = document.createElement('span');
                locationSpan.className = 'calendar-result-location';
                locationSpan.textContent = locationLabels.join(' • ');
                subItem.append(feastSpan, locationSpan);
                subItem.setAttribute('aria-label', t('calendar.groupItemLabel', {
                    name: saint.name,
                    feast: feastLabel,
                    labels: locationLabels.join(', '),
                }));
                makeActivatable(subItem, () => openOnMap(saint, match.markers));
                list.appendChild(subItem);
            });

            details.append(summary, list);
            item.appendChild(details);
            saintsList.appendChild(item);
        });

        markerGroups.forEach(({ marker }) => {
            marker.content.classList.toggle('marker-dimmed', !visibleMarkers.has(marker));
        });
        inRangeMarkers = visibleMarkers;
        updateClustering();
    }

    // region-only locations are left out: a distance to a region's centre
    // would look more precise than it is
    const nearbyLocationCandidates = Array.from(
        saints
            .flatMap((saint) => saint.locations.map((location) => ({ saint, location })))
            .filter(({ location }) => getLocationKind(location) !== 'region')
            .reduce((uniqueCandidates, candidate) => {
                const key = `${candidate.saint.id}|${candidate.location.label}|${candidate.location.lat}|${candidate.location.lng}`;
                if (!uniqueCandidates.has(key)) {
                    uniqueCandidates.set(key, candidate);
                }
                return uniqueCandidates;
            }, new Map())
            .values()
    );

    function setNearbyBusy(isBusy) {
        isLocatingNearby = isBusy;
        if (nearbyFindButton) {
            nearbyFindButton.disabled = isBusy;
            nearbyFindButton.textContent = isBusy
                ? t('nearby.finding')
                : t('nearby.find', { km: NEARBY_RADIUS_KM });
        }
        if (nearbyDiscoverySection) {
            nearbyDiscoverySection.setAttribute('aria-busy', String(isBusy));
        }
    }

    function setNearbyStatus(message) {
        if (nearbyStatus) {
            nearbyStatus.textContent = message;
        }
    }

    function findMarkerEntryForLocation(saintId, location) {
        const markers = saintMarkersById.get(saintId) || [];
        return markers.find(({ location: markerLocation }) => {
            return markerLocation === location
                || (
                    markerLocation.label === location.label
                    && markerLocation.lat === location.lat
                    && markerLocation.lng === location.lng
                );
        });
    }

    function renderNearbyResults(results) {
        if (!nearbyResults) {
            return;
        }
        nearbyResults.innerHTML = '';

        results.forEach(({ saint, location, distanceKm }) => {
            const item = document.createElement('li');
            item.className = 'nearby-result';
            item.tabIndex = 0;
            item.setAttribute('role', 'button');

            const nameSpan = document.createElement('span');
            nameSpan.className = 'saint-list-name';
            nameSpan.textContent = saint.name;

            const labelSpan = document.createElement('span');
            labelSpan.className = 'saint-list-meta';
            labelSpan.textContent = location.label;

            const distanceSpan = document.createElement('span');
            distanceSpan.className = 'nearby-result-distance';
            distanceSpan.textContent = t('nearby.away', { distance: formatApproxDistance(distanceKm) });

            item.append(nameSpan, labelSpan, distanceSpan);

            const activate = () => {
                const markers = saintMarkersById.get(saint.id) || [];
                const markerEntry = findMarkerEntryForLocation(saint.id, location);
                if (markerEntry) {
                    const sharedPlacements = markerEntry.placements.length > 1 ? markerEntry.placements : null;
                    selectSaint(saint, markers, markerEntry.marker, sharedPlacements);
                } else if (markers.length > 0) {
                    selectSaint(saint, markers);
                }
            };

            item.addEventListener('click', activate);
            item.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    activate();
                }
            });

            nearbyResults.appendChild(item);
        });
    }

    function updateUserLocationMarker(userPosition) {
        if (!userLocationMarker) {
            const markerElement = document.createElement('div');
            markerElement.className = 'user-location-marker';
            userLocationMarker = new AdvancedMarkerElement({
                map,
                position: userPosition,
                title: t('nearby.yourLocation'),
                content: markerElement,
            });
            return;
        }

        userLocationMarker.position = userPosition;
        userLocationMarker.map = map;
    }

    function fitMapToNearbyResults(userPosition, results) {
        if (results.length === 0) {
            map.panTo(userPosition);
            map.setZoom(9);
            return;
        }

        const bounds = new google.maps.LatLngBounds();
        bounds.extend(userPosition);
        results.forEach(({ location }) => bounds.extend({ lat: location.lat, lng: location.lng }));
        map.fitBounds(bounds, { top: 100, right: 100, bottom: 220, left: 100 });
    }

    function getNearbyResults(userPosition) {
        return nearbyLocationCandidates
            .map((candidate) => ({
                ...candidate,
                distanceKm: haversineDistanceKm(userPosition, {
                    lat: candidate.location.lat,
                    lng: candidate.location.lng,
                }),
            }))
            .filter(({ distanceKm }) => distanceKm <= NEARBY_RADIUS_KM)
            .sort((a, b) => a.distanceKm - b.distanceKm);
    }

    function getGeolocationErrorMessage(error) {
        if (!error) {
            return t('nearby.errorGeneric');
        }

        if (error.code === error.PERMISSION_DENIED) {
            return t('nearby.errorDenied');
        }
        if (error.code === error.POSITION_UNAVAILABLE) {
            return t('nearby.errorUnavailable');
        }
        if (error.code === error.TIMEOUT) {
            return t('nearby.errorTimeout');
        }
        return t('nearby.errorGeneric');
    }

    function initNearbyDiscovery() {
        if (!nearbyFindButton) {
            return;
        }

        nearbyFindButton.addEventListener('click', () => {
            if (isLocatingNearby) {
                return;
            }

            if (!navigator.geolocation) {
                setNearbyStatus(t('nearby.unsupported'));
                return;
            }

            setNearbyBusy(true);
            setNearbyStatus(t('nearby.requesting'));

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const userPosition = {
                        lat: position.coords.latitude,
                        lng: position.coords.longitude,
                    };

                    const nearbyMatches = getNearbyResults(userPosition);
                    updateUserLocationMarker(userPosition);
                    fitMapToNearbyResults(userPosition, nearbyMatches);
                    renderNearbyResults(nearbyMatches);

                    if (nearbyMatches.length === 0) {
                        setNearbyStatus(t('nearby.none', { km: NEARBY_RADIUS_KM }));
                    } else {
                        setNearbyStatus(t('nearby.found', { count: nearbyMatches.length, km: NEARBY_RADIUS_KM }));
                    }

                    setNearbyBusy(false);
                },
                (error) => {
                    setNearbyStatus(getGeolocationErrorMessage(error));
                    setNearbyBusy(false);
                },
                {
                    enableHighAccuracy: false,
                    timeout: 10000,
                    maximumAge: 300000,
                }
            );
        });
    }

    function initDateFilterControls() {
        [fromMonthSelect, toMonthSelect].forEach(populateMonthSelect);

        const today = new Date();
        const month = today.getMonth();
        const day = today.getDate();
        const clampedDay = Math.min(day, DAYS_IN_MONTH[month]);

        fromMonthSelect.value = month;
        toMonthSelect.value = month;
        populateDaySelect(fromDaySelect, month);
        populateDaySelect(toDaySelect, month);
        fromDaySelect.value = clampedDay;
        toDaySelect.value = clampedDay;

        fromMonthSelect.addEventListener('change', () => {
            populateDaySelect(fromDaySelect, Number(fromMonthSelect.value));
            applyFilter();
        });
        toMonthSelect.addEventListener('change', () => {
            populateDaySelect(toDaySelect, Number(toMonthSelect.value));
            applyFilter();
        });
        fromDaySelect.addEventListener('change', applyFilter);
        toDaySelect.addEventListener('change', applyFilter);
    }

    // Movable feasts (e.g. "Third Sunday of Pascha") fall on a different date
    // each year, so they're placed per displayed year in getCalendarDayEntries().
    // Calendar entries are per date, so a saint with secondary feasts
    // (`otherFeasts`) appears on each of its days; `other` is set for those.
    const compareEntriesByName = (a, b) => a.saint.name.localeCompare(b.saint.name, CURRENT_LANGUAGE);
    const calendarEntries = entries.flatMap(({ saint, feasts }) =>
        feasts.map(({ feast, rule, other, markers }) => ({ saint, markers, feast, rule, other })));
    const movableFeastEntries = calendarEntries.filter((entry) => isMovableFeast(entry.rule));
    const fixedFeastEntries = calendarEntries
        .filter((entry) => entry.feast && !isMovableFeast(entry.rule))
        .sort((a, b) => {
            if (a.feast.month !== b.feast.month) {
                return a.feast.month - b.feast.month;
            }
            if (a.feast.day !== b.feast.day) {
                return a.feast.day - b.feast.day;
            }
            return compareEntriesByName(a, b);
        });

    const feastEntriesByDay = fixedFeastEntries.reduce((daysMap, entry) => {
        const key = dayCode(entry.feast.month, entry.feast.day);
        const dayEntries = daysMap.get(key) || [];
        dayEntries.push(entry);
        daysMap.set(key, dayEntries);
        return daysMap;
    }, new Map());

    const today = new Date();
    let currentCalendarMonth = today.getMonth();
    let currentCalendarYear = today.getFullYear();
    let selectedCalendarDay = null;

    function formatMonthDay(month, day) {
        return formatLocalizedMonthDay(month, day);
    }

    function getCalendarDayEntries(year, month, day) {
        // A February 29 feast (e.g. St. John Cassian) is kept on February 28
        // in years without a leap day.
        const fixedEntries = [
            ...(feastEntriesByDay.get(dayCode(month, day)) || []),
            ...(month === 1 && day === 28 && !isLeapYear(year) ? feastEntriesByDay.get(dayCode(1, 29)) || [] : []),
        ];
        const movableEntries = movableFeastEntries.filter(({ rule }) => {
            const feast = getMovableFeastDate(rule, year);
            return feast.month === month && feast.day === day;
        });
        const dayEntries = movableEntries.length === 0
            ? fixedEntries
            : [...fixedEntries, ...movableEntries].sort(compareEntriesByName);
        // One row per saint: their first feast of the day that isn't tied to
        // a place, plus each feast tied to a different place (e.g. the
        // Theotokos's icons kept on that day), shown as a group.
        const rows = new Map();
        dayEntries.forEach((entry) => {
            const row = rows.get(entry.saint.id) || { saint: entry.saint, entries: [], keys: new Set() };
            const key = Number.isInteger(entry.other?.location) ? entry.other.location : 'general';
            if (!row.keys.has(key)) {
                row.keys.add(key);
                // the general feast leads the group
                if (key === 'general') {
                    row.entries.unshift(entry);
                } else {
                    row.entries.push(entry);
                }
            }
            rows.set(entry.saint.id, row);
        });
        return Array.from(rows.values(), ({ saint, entries: rowEntries }) => ({ saint, entries: rowEntries }));
    }

    function getUniqueLocationLabels(markers) {
        return Array.from(new Set(markers.map(({ location }) => location.label)));
    }

    function renderCalendarResults() {
        if (!calendarResultsSummary || !calendarResultsList) {
            return;
        }

        calendarResultsList.innerHTML = '';

        if (selectedCalendarDay === null) {
            calendarResultsSummary.textContent = t('calendar.chooseDay');
            return;
        }

        const selectedEntries = getCalendarDayEntries(currentCalendarYear, currentCalendarMonth, selectedCalendarDay);
        const selectedLabel = formatMonthDay(currentCalendarMonth, selectedCalendarDay);

        if (selectedEntries.length === 0) {
            calendarResultsSummary.textContent = t('calendar.noEntriesOn', { date: selectedLabel });
            return;
        }

        calendarResultsSummary.textContent = t('calendar.saintsOn', { count: selectedEntries.length, date: selectedLabel });

        const openOnMap = (saint, markers) => {
            selectSaint(saint, markers);
            closeFeastCalendarModal({ restoreFocus: false, focusTarget: mapElement });
        };

        selectedEntries.forEach(({ saint, entries: rowEntries }) => {
            const item = document.createElement('li');
            item.className = 'calendar-result';
            if (rowEntries.length === 1) {
                item.appendChild(buildCalendarResultButton(saint, rowEntries[0], openOnMap));
            } else {
                item.appendChild(buildCalendarResultGroup(saint, rowEntries, openOnMap));
            }
            calendarResultsList.appendChild(item);
        });
    }

    function getCalendarFeastLabel(saint, other, { withDate = true } = {}) {
        if (!other) {
            return isMovableFeast(saint) ? saint.movableFeastLabel : saint.feastDay;
        }
        return isMovableFeast(other) || !withDate ? other.label : other.text;
    }

    // one saint with one feast on the selected day
    function buildCalendarResultButton(saint, { markers, other }, openOnMap) {
        const feastDay = getCalendarFeastLabel(saint, other);

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'calendar-result-button';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'saint-list-name';
        nameSpan.textContent = saint.name;

        const metaSpan = document.createElement('span');
        metaSpan.className = 'saint-list-meta';
        metaSpan.textContent = `${saint.title} — ${feastDay}`;

        const locationSpan = document.createElement('span');
        locationSpan.className = 'calendar-result-location';
        const locationLabels = getUniqueLocationLabels(markers);
        locationSpan.textContent = t('calendar.locations', {
            count: locationLabels.length,
            labels: locationLabels.join(' • '),
        });

        button.setAttribute(
            'aria-label',
            t('calendar.resultLabel', {
                name: saint.name,
                title: saint.title,
                feastDay,
                count: locationLabels.length,
            })
        );
        button.append(nameSpan, metaSpan, locationSpan);
        button.addEventListener('click', () => openOnMap(saint, markers));
        return button;
    }

    // One saint with several feasts tied to different places on the selected
    // day (e.g. icons of the Theotokos): a collapsible row listing each feast,
    // plus a button showing all their places at once.
    function buildCalendarResultGroup(saint, rowEntries, openOnMap) {
        const details = document.createElement('details');
        details.className = 'calendar-result-group';

        const summary = document.createElement('summary');
        summary.className = 'calendar-result-button';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'saint-list-name';
        nameSpan.textContent = saint.name;
        const metaSpan = document.createElement('span');
        metaSpan.className = 'saint-list-meta';
        metaSpan.textContent = `${saint.title} — ${t('calendar.groupFeasts', { count: rowEntries.length })}`;
        summary.append(nameSpan, metaSpan);

        const allMarkers = Array.from(new Map(rowEntries
            .flatMap(({ markers }) => markers)
            .map((entry) => [entry.marker, entry])).values());

        const list = document.createElement('ul');
        list.className = 'calendar-result-group-list';

        const showAll = document.createElement('button');
        showAll.type = 'button';
        showAll.className = 'calendar-result-show-all';
        showAll.textContent = t('calendar.groupShowAll', { count: allMarkers.length });
        showAll.addEventListener('click', () => openOnMap(saint, allMarkers));
        const showAllItem = document.createElement('li');
        showAllItem.appendChild(showAll);
        list.appendChild(showAllItem);

        rowEntries.forEach(({ markers, other }) => {
            const feastLabel = getCalendarFeastLabel(saint, other, { withDate: false });
            const locationLabels = getUniqueLocationLabels(markers);

            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'calendar-result-button';
            const feastSpan = document.createElement('span');
            feastSpan.className = 'saint-list-meta';
            feastSpan.textContent = feastLabel;
            const locationSpan = document.createElement('span');
            locationSpan.className = 'calendar-result-location';
            locationSpan.textContent = locationLabels.join(' • ');
            button.append(feastSpan, locationSpan);
            button.setAttribute('aria-label', t('calendar.groupItemLabel', {
                name: saint.name,
                feast: feastLabel,
                labels: locationLabels.join(', '),
            }));
            button.addEventListener('click', () => openOnMap(saint, markers));

            const item = document.createElement('li');
            item.appendChild(button);
            list.appendChild(item);
        });

        details.append(summary, list);
        return details;
    }

    function focusSelectedCalendarDay() {
        if (!calendarGrid || selectedCalendarDay === null) {
            return;
        }

        const selectedButton = calendarGrid.querySelector('.feast-calendar-day[aria-pressed="true"]');
        if (selectedButton instanceof HTMLButtonElement) {
            selectedButton.focus();
        }
    }

    function selectCalendarDay(day) {
        const shouldRestoreFocus = document.activeElement instanceof HTMLElement
            && calendarGrid instanceof HTMLElement
            && calendarGrid.contains(document.activeElement);
        selectedCalendarDay = day;
        renderCalendar(false);
        renderCalendarResults();
        if (shouldRestoreFocus) {
            focusSelectedCalendarDay();
        }
    }

    function changeCalendarMonth(delta) {
        currentCalendarMonth += delta;
        if (currentCalendarMonth < 0) {
            currentCalendarMonth = MONTH_NAMES.length - 1;
            currentCalendarYear -= 1;
        } else if (currentCalendarMonth >= MONTH_NAMES.length) {
            currentCalendarMonth = 0;
            currentCalendarYear += 1;
        }

        selectedCalendarDay = null;
        renderCalendar();
        renderCalendarResults();
    }

    function renderCalendar(updateStatus = true) {
        if (!calendarGrid || !calendarMonthLabel || !calendarStatus) {
            return;
        }

        calendarGrid.innerHTML = '';
        calendarMonthLabel.textContent = `${CURRENT_LOCALE.monthNames[currentCalendarMonth]} ${currentCalendarYear}`;

        const firstWeekday = new Date(currentCalendarYear, currentCalendarMonth, 1).getDay();
        const daysInMonth = currentCalendarMonth === 1 && isLeapYear(currentCalendarYear)
            ? 29
            : DAYS_IN_MONTH[currentCalendarMonth];
        const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
        let feastDayCount = 0;
        let feastSaintCount = 0;

        for (let startIndex = 0; startIndex < totalCells; startIndex += 7) {
            const row = document.createElement('tr');

            for (let weekdayIndex = 0; weekdayIndex < 7; weekdayIndex += 1) {
                const cell = document.createElement('td');
                const day = startIndex + weekdayIndex - firstWeekday + 1;

                if (day < 1 || day > daysInMonth) {
                    cell.className = 'feast-calendar-empty';
                    cell.setAttribute('aria-hidden', 'true');
                    row.appendChild(cell);
                    continue;
                }

                const isLeapDay = currentCalendarMonth === 1 && day === 29;
                const dayEntries = getCalendarDayEntries(currentCalendarYear, currentCalendarMonth, day);
                if (dayEntries.length > 0) {
                    feastDayCount += 1;
                    feastSaintCount += dayEntries.length;

                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'feast-calendar-day';
                    button.setAttribute('aria-pressed', String(selectedCalendarDay === day));
                    button.setAttribute(
                        'aria-label',
                        t('calendar.dayLabel', {
                            date: formatMonthDay(currentCalendarMonth, day),
                            weekday: CURRENT_LOCALE.weekdayNames[(startIndex + weekdayIndex) % 7],
                            count: dayEntries.length,
                        })
                    );
                    if (selectedCalendarDay === day) {
                        button.classList.add('is-selected');
                    }

                    const numberSpan = document.createElement('span');
                    numberSpan.className = 'feast-calendar-day-number';
                    numberSpan.textContent = day;

                    const countSpan = document.createElement('span');
                    countSpan.className = 'feast-calendar-day-count';
                    countSpan.textContent = t('calendar.dayCount', { count: dayEntries.length });

                    button.append(numberSpan, countSpan);
                    button.addEventListener('click', () => selectCalendarDay(day));
                    cell.appendChild(button);
                } else {
                    const dayLabel = document.createElement('span');
                    dayLabel.className = 'feast-calendar-day-label';
                    dayLabel.textContent = day;
                    if (isLeapDay) {
                        dayLabel.classList.add('feast-calendar-day-label-muted');
                    }
                    cell.appendChild(dayLabel);
                }

                row.appendChild(cell);
            }

            calendarGrid.appendChild(row);
        }

        if (updateStatus) {
            calendarStatus.textContent = feastDayCount === 0
                ? t('calendar.noEntriesInMonth', { month: CURRENT_LOCALE.monthNames[currentCalendarMonth] })
                : t('calendar.monthSummary', {
                    month: CURRENT_LOCALE.monthNames[currentCalendarMonth],
                    days: feastDayCount,
                    saints: feastSaintCount,
                });
        }
    }

    function initFeastCalendar() {
        if (!calendarPrevMonthButton || !calendarNextMonthButton || !calendarGrid) {
            return;
        }

        calendarPrevMonthButton.addEventListener('click', () => changeCalendarMonth(-1));
        calendarNextMonthButton.addEventListener('click', () => changeCalendarMonth(1));
        renderCalendar();
        renderCalendarResults();
    }

    function initFeastCalendarModal() {
        if (!feastCalendarOpenButton || !feastCalendarModal) {
            return;
        }

        let lastFocusedElement = null;
        const dialog = feastCalendarModal.querySelector('.feast-calendar-dialog');

        function trapFocus(e) {
            if (e.key !== 'Tab' || !dialog) {
                return;
            }

            const focusableElements = Array.from(
                dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
            ).filter((element) => !element.hasAttribute('disabled'));

            if (focusableElements.length === 0) {
                return;
            }

            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];

            if (e.shiftKey && document.activeElement === firstElement) {
                e.preventDefault();
                lastElement.focus();
            } else if (!e.shiftKey && document.activeElement === lastElement) {
                e.preventDefault();
                firstElement.focus();
            }
        }

        function handleKeydown(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeModal();
                return;
            }

            trapFocus(e);
        }

        function openModal() {
            lastFocusedElement = document.activeElement;
            renderCalendar(false);
            renderCalendarResults();
            feastCalendarModal.hidden = false;
            feastCalendarOpenButton.setAttribute('aria-expanded', 'true');
            feastCalendarModal.addEventListener('keydown', handleKeydown);
            if (selectedCalendarDay !== null) {
                focusSelectedCalendarDay();
            } else {
                calendarPrevMonthButton.focus();
            }
        }

        function closeModal({ restoreFocus = true, focusTarget = null } = {}) {
            feastCalendarModal.hidden = true;
            feastCalendarOpenButton.setAttribute('aria-expanded', 'false');
            feastCalendarModal.removeEventListener('keydown', handleKeydown);
            if (restoreFocus) {
                const restoreTarget = lastFocusedElement instanceof HTMLElement && lastFocusedElement.isConnected
                    ? lastFocusedElement
                    : feastCalendarOpenButton;
                restoreTarget.focus();
            } else if (focusTarget instanceof HTMLElement) {
                focusTarget.focus();
            }
        }

        closeFeastCalendarModal = closeModal;
        feastCalendarOpenButton.addEventListener('click', openModal);
        feastCalendarModal.querySelectorAll('[data-feast-calendar-close]').forEach((el) => {
            el.addEventListener('click', closeModal);
        });
    }

    // Alphabetical "search by name" popup: a separate, always-complete
    // A-Z list of every saint (independent of the feast-day range filter
    // above), which can be scrolled or narrowed by typing.
    function initSaintSearchModal() {
        const openButton = document.getElementById('saint-search-open');
        const modal = document.getElementById('saint-search-modal');
        const searchInput = document.getElementById('saint-search-input');
        const resultsList = document.getElementById('saint-search-results');
        if (!openButton || !modal || !searchInput || !resultsList) {
            return;
        }

        // Sorted once up-front so the popup always lists saints alphabetically,
        // by given name rather than by any leading title/prefix (e.g. "St.", "Apostle").
        const namePrefixes = NAME_TITLE_PREFIXES_BY_LANGUAGE[CURRENT_LANGUAGE] || NAME_TITLE_PREFIXES;
        const alphabeticalEntries = [...entries]
            .map((entry) => ({
                ...entry,
                sortKey: getNameSortKey(entry.saint.name, namePrefixes),
                // Matches both the displayed and the original English name,
                // ignoring case and accents.
                searchText: normalizeForSearch(`${entry.saint.name} ${entry.saint.sourceName}`),
            }))
            .sort((a, b) => a.sortKey.localeCompare(b.sortKey, CURRENT_LANGUAGE));

        let lastFocusedElement = null;

        function renderResults() {
            const term = normalizeForSearch(searchInput.value.trim());
            const filtered = term.length > 0
                ? alphabeticalEntries.filter(({ searchText }) => searchText.includes(term))
                : alphabeticalEntries;

            resultsList.innerHTML = '';

            if (filtered.length === 0) {
                const empty = document.createElement('li');
                empty.className = 'saint-search-empty';
                empty.textContent = t('search.empty');
                resultsList.appendChild(empty);
                return;
            }

            let currentLetter = null;
            filtered.forEach(({ saint, markers, sortKey }) => {
                // Strip accents so e.g. "Ά" and "Α" share one heading.
                const letter = sortKey.charAt(0).normalize('NFD').replace(/\p{M}/gu, '').toLocaleUpperCase(CURRENT_LANGUAGE);
                if (letter !== currentLetter) {
                    currentLetter = letter;
                    const heading = document.createElement('li');
                    heading.className = 'saint-search-letter';
                    heading.setAttribute('aria-hidden', 'true');
                    heading.textContent = letter;
                    resultsList.appendChild(heading);
                }

                const item = document.createElement('li');
                item.className = 'saint-search-result';
                item.tabIndex = 0;
                item.setAttribute('role', 'button');

                const nameSpan = document.createElement('span');
                nameSpan.className = 'saint-list-name';
                nameSpan.textContent = saint.name;

                const metaSpan = document.createElement('span');
                metaSpan.className = 'saint-list-meta';
                metaSpan.textContent = `${saint.title} — ${saint.feastDay}`;

                item.append(nameSpan, metaSpan);

                const activate = () => {
                    selectSaint(saint, markers);
                    closeModal();
                };

                item.addEventListener('click', activate);
                item.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        activate();
                    }
                });

                resultsList.appendChild(item);
            });
        }

        function openModal() {
            lastFocusedElement = document.activeElement;
            searchInput.value = '';
            renderResults();
            modal.hidden = false;
            openButton.setAttribute('aria-expanded', 'true');
            searchInput.focus();
            document.addEventListener('keydown', handleKeydown);
        }

        function closeModal() {
            modal.hidden = true;
            openButton.setAttribute('aria-expanded', 'false');
            document.removeEventListener('keydown', handleKeydown);
            if (lastFocusedElement instanceof HTMLElement) {
                lastFocusedElement.focus();
            }
        }

        function handleKeydown(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeModal();
            }
        }

        openButton.addEventListener('click', openModal);
        modal.querySelectorAll('[data-saint-search-close]').forEach((el) => {
            el.addEventListener('click', closeModal);
        });
        searchInput.addEventListener('input', renderResults);
    }

    // "Filter by date range" popup: the From/To selects and the list of
    // matching saints. The selected range also keeps dimming out-of-range
    // map markers after the popup is closed.
    function initDateFilterModal() {
        const openButton = document.getElementById('date-filter-open');
        const modal = document.getElementById('date-filter-modal');
        if (!openButton || !modal) {
            return;
        }

        let lastFocusedElement = null;

        function openModal() {
            lastFocusedElement = document.activeElement;
            modal.hidden = false;
            openButton.setAttribute('aria-expanded', 'true');
            fromMonthSelect.focus();
            document.addEventListener('keydown', handleKeydown);
        }

        function closeModal() {
            if (modal.hidden) {
                return;
            }
            modal.hidden = true;
            openButton.setAttribute('aria-expanded', 'false');
            document.removeEventListener('keydown', handleKeydown);
            if (lastFocusedElement instanceof HTMLElement) {
                lastFocusedElement.focus();
            }
        }

        function handleKeydown(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeModal();
                return;
            }

            if (e.key !== 'Tab') {
                return;
            }

            const focusableElements = Array.from(
                modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
            ).filter((element) => !element.hasAttribute('disabled'));
            if (focusableElements.length === 0) {
                return;
            }

            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];
            if (e.shiftKey && document.activeElement === firstElement) {
                e.preventDefault();
                lastElement.focus();
            } else if (!e.shiftKey && document.activeElement === lastElement) {
                e.preventDefault();
                firstElement.focus();
            }
        }

        closeDateFilterModal = closeModal;
        openButton.addEventListener('click', openModal);
        modal.querySelectorAll('[data-date-filter-close]').forEach((el) => {
            el.addEventListener('click', closeModal);
        });
    }

    function initMapKindControls() {
        const checkboxes = document.querySelectorAll('#map-kinds input[type="checkbox"]');
        checkboxes.forEach((checkbox) => {
            checkbox.checked = shownLocationKinds.has(checkbox.value);
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    shownLocationKinds.add(checkbox.value);
                } else {
                    shownLocationKinds.delete(checkbox.value);
                }
                saveShownLocationKinds(shownLocationKinds);
                updateClustering();
            });
        });
    }

    initMapKindControls();
    initDateFilterControls();
    applyFilter();
    initDateFilterModal();
    initFeastCalendar();
    initFeastCalendarModal();
    initSaintSearchModal();
    initNearbyDiscovery();
}

// Covers the map area with a translated error message. It's a sibling of
// #map rather than a child, so Google rendering its own error screen into #map
// can't overwrite it. Technical details stay in the console.
function showMapError() {
    const mapElement = document.getElementById('map');
    if (!mapElement || document.querySelector('.map-error')) return;
    const message = document.createElement('p');
    message.className = 'map-error';
    message.setAttribute('role', 'alert');
    message.textContent = t('map.loadError');
    mapElement.after(message);
}

// Called by the Maps JS API when the key is rejected (e.g. the page URL isn't
// in the key's allowed HTTP referrers, invalid key, billing disabled).
window.gm_authFailure = () => {
    console.error('Google Maps rejected the API key. Check its HTTP referrer restrictions.');
    showMapError();
};

async function loadGoogleMapsAPI() {
    const config_response = await fetch('/api/v1/config');
    if (!config_response.ok) {
        console.error('Failed to load config.');
        showMapError();
        return null;
    }
    const config = await config_response.json();
    const apiKey = config.apiKey;
    if (!apiKey) {
        console.error('API key is not available.');
        showMapError();
        return null;
    }

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&language=${CURRENT_LANGUAGE}&loading=async&callback=initMap`;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);

    script.onerror = function () {
        console.error('Google Maps API failed to load.');
        showMapError();
    };
}

// Start loading after DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    initPanelToggles();
    initAboutModal();
    const nearbyFindButton = document.getElementById('nearby-find-button');
    if (nearbyFindButton) {
        nearbyFindButton.textContent = t('nearby.find', { km: NEARBY_RADIUS_KM });
    }
    loadGoogleMapsAPI();
    loadVersionInfo();
});

// Lets the site be installed as an app; see sw.js for what works offline.
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
}
