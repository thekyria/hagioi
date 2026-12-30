import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SAINTS_PATH = path.join(REPO_ROOT, 'public', 'data', 'saints.json');
const ICONS_DIR = path.join(REPO_ROOT, 'public', 'assets', 'icons');
const SCRIPT_PATH = path.join(REPO_ROOT, 'public', 'script.js');
// Hand-checked links from a source's entries to hagioi saints, and the shape of
// that source's ids.
const SOURCE_MAPS = [
  { file: 'saint-gr-map.json', key: /^\d+$/, keyHint: 'a numeric saint.gr id' },
  { file: 'monasticrepublic-map.json', key: /^[a-z]+\/[a-z0-9-]+$/, keyHint: 'a "<month>/<slug>" path' },
  { file: 'synaxarion-map.json', key: /^\d+$/, keyHint: 'a numeric synaxarion.gr id' },
];

const REQUIRED_FIELDS = ['id', 'name', 'feastDay', 'title', 'icon', 'bio', 'locations'];
// Fixed feasts are "<Month> <day>"; movable feasts have a free-text feastDay
// label plus either an integer `paschaOffset` (days after Pascha, negative
// before) or `nextWeekday` ({ weekday: "Sunday", onOrAfter: "<Month> <day>" }:
// the first such weekday on or after that date).
const FIXED_FEAST_DAY_REGEX = /^(?:January|February|March|April|May|June|July|August|September|October|November|December) (?:[1-9]|[12]\d|3[01])$/;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // February 29 is allowed
// The Pascha cycle runs from the Sunday of the Publican and the Pharisee
// (Pascha - 70) to All Saints (Pascha + 56); allow a little slack around it.
const MAX_PASCHA_OFFSET = 100;

// Reads a `const NAME = [ "...", ... ];` string array from public/script.js, so
// the checks below use the same name prefixes as the app.
function readScriptStringArray(source, name) {
  const match = source.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`));
  if (!match) {
    throw new Error(`couldn't find ${name} in public/script.js`);
  }
  return JSON.parse(match[1].replace(/,\s*\]$/, ']'));
}

// Same as getNameSortKey() in public/script.js.
function getNameSortKey(name, prefixes) {
  const prefix = prefixes.find((candidate) => name.startsWith(candidate));
  return prefix ? name.slice(prefix.length) : name;
}

let namePrefixes;
let greekNamePrefixes;
// explicit `kind` values a location may have ("life" is the default, so it's left out)
let locationKinds;
try {
  const scriptSource = readFileSync(SCRIPT_PATH, 'utf8');
  namePrefixes = readScriptStringArray(scriptSource, 'NAME_TITLE_PREFIXES');
  greekNamePrefixes = readScriptStringArray(scriptSource, 'GREEK_NAME_TITLE_PREFIXES');
  locationKinds = readScriptStringArray(scriptSource, 'LOCATION_KINDS').filter((kind) => kind !== 'life');
} catch (error) {
  console.error(`Failed to read constants from public/script.js: ${error.message}`);
  process.exit(1);
}

// Checks a fixed "<Month> <day>" date; returns an error message or null.
function checkFixedDate(feastDay) {
  if (!FIXED_FEAST_DAY_REGEX.test(feastDay)) {
    return `"${feastDay}" is not "<Month> <day>"`;
  }
  const [monthName, day] = feastDay.split(' ');
  return Number(day) > DAYS_IN_MONTH[MONTH_NAMES.indexOf(monthName)] ? `"${feastDay}" is not a real date` : null;
}

function isValidPaschaOffset(value) {
  return Number.isInteger(value) && Math.abs(value) <= MAX_PASCHA_OFFSET;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Problem with a `nextWeekday` rule, or null if it's valid.
function checkNextWeekday(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
    return 'must be an object { weekday, onOrAfter }';
  }
  if (!WEEKDAY_NAMES.includes(rule.weekday)) {
    return `weekday must be one of ${WEEKDAY_NAMES.join(', ')}`;
  }
  const dateProblem = isNonEmptyString(rule.onOrAfter) ? checkFixedDate(rule.onOrAfter) : 'must be a string';
  if (dateProblem) {
    return `onOrAfter ${dateProblem}`;
  }
  if (rule.onOrAfter === 'February 29') {
    return 'onOrAfter must not be February 29';
  }
  const extra = Object.keys(rule).find((key) => !['weekday', 'onOrAfter'].includes(key));
  return extra ? `has unexpected field "${extra}"` : null;
}

function describeSaint(saint, index) {
  if (saint && typeof saint === 'object') {
    const key = typeof saint.id === 'string' && saint.id.trim() !== ''
      ? saint.id
      : (typeof saint.name === 'string' && saint.name.trim() !== '' ? saint.name : '<missing-id-and-name>');
    return `${key} (index ${index})`;
  }

  return `<invalid-entry> (index ${index})`;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function addError(errors, saint, index, message) {
  errors.push(`${describeSaint(saint, index)}: ${message}`);
}

function addWarning(warnings, message) {
  warnings.push(message);
}

let saints;
try {
  saints = JSON.parse(readFileSync(SAINTS_PATH, 'utf8'));
} catch (error) {
  console.error(`Failed to read or parse ${SAINTS_PATH}: ${error.message}`);
  process.exit(1);
}

if (!Array.isArray(saints)) {
  console.error(`Expected ${SAINTS_PATH} to contain a top-level JSON array.`);
  process.exit(1);
}

const errors = [];
const warnings = [];
const seenIdToFirstIndex = new Map();
const referencedIcons = new Set();

saints.forEach((saint, index) => {
  if (!saint || typeof saint !== 'object' || Array.isArray(saint)) {
    addError(errors, saint, index, 'entry must be an object');
    return;
  }

  for (const field of REQUIRED_FIELDS) {
    if (!(field in saint)) {
      addError(errors, saint, index, `missing required field "${field}"`);
      continue;
    }

    if (field === 'locations') {
      if (!Array.isArray(saint.locations) || saint.locations.length === 0) {
        addError(errors, saint, index, 'locations must be a non-empty array');
      }
      continue;
    }

    if (!isNonEmptyString(saint[field])) {
      addError(errors, saint, index, `field "${field}" must be a non-empty string`);
    }
  }

  if (isNonEmptyString(saint.id)) {
    const firstIndex = seenIdToFirstIndex.get(saint.id);
    if (typeof firstIndex === 'number') {
      addError(errors, saint, index, `duplicate id "${saint.id}" (first seen at index ${firstIndex})`);
    } else {
      seenIdToFirstIndex.set(saint.id, index);
    }
  }

  if ('paschaOffset' in saint && 'nextWeekday' in saint) {
    addError(errors, saint, index, 'a movable feast needs either paschaOffset or nextWeekday, not both');
  }
  if ('paschaOffset' in saint || 'nextWeekday' in saint) {
    if ('paschaOffset' in saint && !isValidPaschaOffset(saint.paschaOffset)) {
      addError(errors, saint, index, `paschaOffset must be an integer between -${MAX_PASCHA_OFFSET} and ${MAX_PASCHA_OFFSET}`);
    }
    const ruleProblem = 'nextWeekday' in saint ? checkNextWeekday(saint.nextWeekday) : null;
    if (ruleProblem) {
      addError(errors, saint, index, `nextWeekday ${ruleProblem}`);
    }
    if (isNonEmptyString(saint.feastDay) && FIXED_FEAST_DAY_REGEX.test(saint.feastDay)) {
      addError(errors, saint, index, `fixed feastDay "${saint.feastDay}" must not have a paschaOffset or nextWeekday`);
    }
  } else if (isNonEmptyString(saint.feastDay) && !FIXED_FEAST_DAY_REGEX.test(saint.feastDay)) {
    addError(errors, saint, index, `feastDay "${saint.feastDay}" is not "<Month> <day>"; movable feasts need a paschaOffset or nextWeekday`);
  } else if (isNonEmptyString(saint.feastDay)) {
    const [monthName, day] = saint.feastDay.split(' ');
    if (Number(day) > DAYS_IN_MONTH[MONTH_NAMES.indexOf(monthName)]) {
      addError(errors, saint, index, `feastDay "${saint.feastDay}" is not a real date`);
    }
  }

  // The file is kept in the order the app lists saints (see AGENTS.md).
  const previous = saints[index - 1];
  if (index > 0 && isNonEmptyString(saint.name) && isNonEmptyString(previous?.name)
    && getNameSortKey(previous.name, namePrefixes).localeCompare(getNameSortKey(saint.name, namePrefixes), 'en') > 0) {
    addError(errors, saint, index, `out of alphabetical order: "${saint.name}" should come before "${previous.name}"`);
  }

  if (isNonEmptyString(saint.icon)) {
    referencedIcons.add(saint.icon);
    if (!existsSync(path.join(ICONS_DIR, saint.icon))) {
      // TODO: Revisit severity once icon assets are curated and committed.
      addWarning(warnings, `${describeSaint(saint, index)}: icon file missing at public/assets/icons/${saint.icon}`);
    }
  }

  if (Array.isArray(saint.locations)) {
    saint.locations.forEach((location, locationIndex) => {
      if (!location || typeof location !== 'object' || Array.isArray(location)) {
        addError(errors, saint, index, `locations[${locationIndex}] must be an object`);
        return;
      }

      if (!isNonEmptyString(location.label)) {
        addError(errors, saint, index, `locations[${locationIndex}].label must be a non-empty string`);
      }

      if (typeof location.lat !== 'number' || Number.isNaN(location.lat)) {
        addError(errors, saint, index, `locations[${locationIndex}].lat must be a number`);
      } else if (location.lat < -90 || location.lat > 90) {
        addError(errors, saint, index, `locations[${locationIndex}].lat must be between -90 and 90`);
      }

      if (typeof location.lng !== 'number' || Number.isNaN(location.lng)) {
        addError(errors, saint, index, `locations[${locationIndex}].lng must be a number`);
      } else if (location.lng < -180 || location.lng > 180) {
        addError(errors, saint, index, `locations[${locationIndex}].lng must be between -180 and 180`);
      }

      if ('kind' in location && !locationKinds.includes(location.kind)) {
        addError(errors, saint, index, `locations[${locationIndex}].kind must be one of ${locationKinds.join(', ')} (leave it out for a place from the saint's life)`);
      }
    });
  }

  // Secondary feasts: [{ label, feastDay: "<Month> <day>" } | { label, paschaOffset } | { label, nextWeekday }],
  // optionally with `location`, the index of the place the feast belongs to
  if ('otherFeasts' in saint) {
    if (!Array.isArray(saint.otherFeasts) || saint.otherFeasts.length === 0) {
      addError(errors, saint, index, 'otherFeasts must be a non-empty array when present');
    } else {
      saint.otherFeasts.forEach((other, otherIndex) => {
        const where = `otherFeasts[${otherIndex}]`;
        if (!other || typeof other !== 'object' || Array.isArray(other)) {
          addError(errors, saint, index, `${where} must be an object`);
          return;
        }
        if (!isNonEmptyString(other.label)) {
          addError(errors, saint, index, `${where}.label must be a non-empty string`);
        }
        const hasDate = 'feastDay' in other;
        const hasOffset = 'paschaOffset' in other;
        const hasWeekday = 'nextWeekday' in other;
        if (hasDate + hasOffset + hasWeekday !== 1) {
          addError(errors, saint, index, `${where} needs exactly one of feastDay, paschaOffset or nextWeekday`);
        } else if (hasWeekday) {
          const problem = checkNextWeekday(other.nextWeekday);
          if (problem) {
            addError(errors, saint, index, `${where}.nextWeekday ${problem}`);
          }
        } else if (hasDate) {
          const problem = isNonEmptyString(other.feastDay) ? checkFixedDate(other.feastDay) : 'must be a string';
          if (problem) {
            addError(errors, saint, index, `${where}.feastDay ${problem}`);
          }
        } else if (!isValidPaschaOffset(other.paschaOffset)) {
          addError(errors, saint, index, `${where}.paschaOffset must be an integer between -${MAX_PASCHA_OFFSET} and ${MAX_PASCHA_OFFSET}`);
        }
        // optional link to the place the feast belongs to (e.g. an icon's feast)
        if ('location' in other && !(Number.isInteger(other.location) && other.location >= 0
          && other.location < (Array.isArray(saint.locations) ? saint.locations.length : 0))) {
          addError(errors, saint, index, `${where}.location must be the index of one of the saint's locations`);
        }
        for (const key of Object.keys(other)) {
          if (!['label', 'feastDay', 'paschaOffset', 'nextWeekday', 'location'].includes(key)) {
            addError(errors, saint, index, `${where} has unexpected field "${key}"`);
          }
        }
      });
    }
  }
});

if (!existsSync(ICONS_DIR)) {
  addWarning(warnings, 'Icon directory is missing: public/assets/icons');
} else {
  const iconFiles = readdirSync(ICONS_DIR)
    .filter((name) => !name.startsWith('.'));

  for (const iconFile of iconFiles) {
    if (!referencedIcons.has(iconFile)) {
      addWarning(warnings, `Unreferenced icon file: public/assets/icons/${iconFile}`);
    }
  }
}

// Translation overlays (public/data/saints.<lang>.json): objects keyed by saint
// id with translated name/title/bio and location labels (matched by index).
// They must stay in sync with saints.json so every saint is fully translated.
const TRANSLATION_FILE_REGEX = /^saints\.([a-z]{2})\.json$/;
// A "region" location sits at the region's centre and is drawn as approximate.
// Markers are grouped by coordinates, so one that shares its spot with an exact
// place (e.g. a city used as the region's centre) would be drawn as exact.
const exactSpots = new Set();
for (const saint of saints) {
  for (const location of Array.isArray(saint?.locations) ? saint.locations : []) {
    if (location?.kind !== 'region') exactSpots.add(`${location?.lat},${location?.lng}`);
  }
}
saints.forEach((saint, index) => {
  (Array.isArray(saint?.locations) ? saint.locations : []).forEach((location, locationIndex) => {
    if (location?.kind === 'region' && exactSpots.has(`${location.lat},${location.lng}`)) {
      addError(errors, saint, index, `locations[${locationIndex}] is a region but shares its coordinates with an exact place; use the region's centre`);
    }
  });
});

const REQUIRED_TRANSLATION_FILES = ['saints.el.json'];
const TRANSLATION_STRING_FIELDS = ['name', 'title', 'bio'];
const TRANSLATION_ALLOWED_FIELDS = new Set([...TRANSLATION_STRING_FIELDS, 'locations', 'feastDay', 'otherFeasts']);
const saintsById = new Map(
  saints.filter((saint) => saint && isNonEmptyString(saint.id)).map((saint) => [saint.id, saint])
);
const translationFiles = [...new Set([
  ...REQUIRED_TRANSLATION_FILES,
  ...readdirSync(path.dirname(SAINTS_PATH)).filter((name) => TRANSLATION_FILE_REGEX.test(name)),
])];

for (const fileName of translationFiles) {
  const filePath = path.join(path.dirname(SAINTS_PATH), fileName);
  let translations;
  try {
    translations = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`${fileName}: failed to read or parse: ${error.message}`);
    continue;
  }

  if (!translations || typeof translations !== 'object' || Array.isArray(translations)) {
    errors.push(`${fileName}: expected a top-level JSON object keyed by saint id`);
    continue;
  }

  for (const [id, translation] of Object.entries(translations)) {
    const saint = saintsById.get(id);
    if (!saint) {
      errors.push(`${fileName}: "${id}" does not match any saint id in saints.json`);
      continue;
    }

    if (!translation || typeof translation !== 'object' || Array.isArray(translation)) {
      errors.push(`${fileName}: "${id}" must be an object`);
      continue;
    }

    for (const field of Object.keys(translation)) {
      if (!TRANSLATION_ALLOWED_FIELDS.has(field)) {
        errors.push(`${fileName}: "${id}" has unexpected field "${field}"`);
      }
    }

    for (const field of TRANSLATION_STRING_FIELDS) {
      if (!isNonEmptyString(translation[field])) {
        errors.push(`${fileName}: "${id}" field "${field}" must be a non-empty string`);
      }
    }

    // Greek names are sorted by the name after one of these prefixes.
    if (fileName === 'saints.el.json' && isNonEmptyString(translation.name)
      && !greekNamePrefixes.some((prefix) => translation.name.startsWith(prefix))) {
      errors.push(`${fileName}: "${id}" name must start with one of GREEK_NAME_TITLE_PREFIXES (public/script.js)`);
    }

    // Fixed dates are formatted by the app; only movable feasts need a translation.
    const isFixedFeast = isNonEmptyString(saint.feastDay) && /^[A-Z][a-z]+ \d+$/.test(saint.feastDay);
    if (!isFixedFeast && !isNonEmptyString(translation.feastDay)) {
      errors.push(`${fileName}: "${id}" needs a translated "feastDay" for "${saint.feastDay}"`);
    } else if (isFixedFeast && 'feastDay' in translation) {
      errors.push(`${fileName}: "${id}" must not translate fixed feastDay "${saint.feastDay}" (formatted by the app)`);
    }

    const expectedLocations = Array.isArray(saint.locations) ? saint.locations.length : 0;
    if (!Array.isArray(translation.locations) || translation.locations.length !== expectedLocations) {
      errors.push(`${fileName}: "${id}" locations must be an array of ${expectedLocations} label(s), matching saints.json order`);
    } else if (!translation.locations.every(isNonEmptyString)) {
      errors.push(`${fileName}: "${id}" locations must contain only non-empty strings`);
    }

    // labels of the secondary feasts, matched by index like locations
    const expectedOtherFeasts = Array.isArray(saint.otherFeasts) ? saint.otherFeasts.length : 0;
    if (expectedOtherFeasts > 0 || 'otherFeasts' in translation) {
      if (!Array.isArray(translation.otherFeasts) || translation.otherFeasts.length !== expectedOtherFeasts
        || !translation.otherFeasts.every(isNonEmptyString)) {
        errors.push(`${fileName}: "${id}" otherFeasts must be an array of ${expectedOtherFeasts} translated label(s), matching saints.json order`);
      }
    }
  }

  for (const id of saintsById.keys()) {
    if (!(id in translations)) {
      errors.push(`${fileName}: missing translation for "${id}"`);
    }
  }
}

// The source maps link a source's entries to the hagioi saints that cover them:
// { "<source id>": "<saint id>" | ["<saint id>", ...] | null }, where null means
// checked by hand and not in hagioi.
for (const { file, key, keyHint } of SOURCE_MAPS) {
  const mapPath = path.join(REPO_ROOT, 'docs', file);
  if (!existsSync(mapPath)) {
    continue;
  }
  let sourceMap;
  try {
    sourceMap = JSON.parse(readFileSync(mapPath, 'utf8'));
  } catch (error) {
    errors.push(`${file}: failed to read or parse: ${error.message}`);
    continue;
  }
  if (!sourceMap || typeof sourceMap !== 'object' || Array.isArray(sourceMap)) {
    errors.push(`${file}: expected a top-level JSON object`);
    continue;
  }
  for (const [sourceId, value] of Object.entries(sourceMap)) {
    const ids = Array.isArray(value) ? value : [value];
    if (!key.test(sourceId)) {
      errors.push(`${file}: key "${sourceId}" must be ${keyHint}`);
    }
    if (value === null) {
      continue;
    }
    if (!ids.length || !ids.every((id) => saintsById.has(id))) {
      errors.push(`${file}: "${sourceId}" must map to existing saint id(s), got ${JSON.stringify(value)}`);
    }
  }
}

for (const warning of warnings) {
  console.warn(`WARNING: ${warning}`);
}

for (const error of errors) {
  console.error(`ERROR: ${error}`);
}

console.log(`Checked ${saints.length} saint entries and ${translationFiles.length} translation file(s); found ${errors.length} error(s) and ${warnings.length} warning(s).`);

process.exit(errors.length > 0 ? 1 : 0);
