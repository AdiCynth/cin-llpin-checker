// Pure CIN / LLPIN parser: no DOM, clock, network, storage or shared state.
//
// parseIdentifiers(text, currentYear) returns { summary, entries }.
// Each non-blank line gives one entry:
//   line        1-based line number in the pasted text (blank lines count)
//   raw         the line exactly as pasted
//   normalized  the cleaned-up form that was checked
//   segments    normalized split into [{ text, isError }], ready to highlight
//   type        'CIN' | 'LLPIN' | 'UNKNOWN'
//   status      'valid' | 'warning' | 'error'
//   parts       decoded fields, or null if the line can't be split into fields
//   errors      [{ code, message, start, end }]
//   warnings    [{ code, message, start, end }]
//   duplicateOf line number of the first occurrence, or null
//
// List numbers ("1."), "CIN:" / "LLPIN:" labels and trailing commas are ignored.
//
// start/end are 1-based positions counted after spaces and hyphens are removed.
// They are null when an issue isn't about one place in the number.
//
// 'valid' means the format is right, not that the company or LLP exists.
// Messages and `raw` contain pasted text: render them as text, never as HTML.

import { STATES, STATE_HINTS } from './data/states.js';
import { COMPANY_CLASSES, CLASS_HINTS } from './data/classes.js';
import { DIVERSIFIED_CODE, NIC_EDITIONS } from './data/industries.js';

const CIN_LENGTH = 21;
const LLPIN_LENGTH = 7;
const EARLIEST_EXPECTED_YEAR = 1850;
const OPC_FIRST_YEAR = 2014;
const PRIVATE_CLASSES = ['PTC', 'OPC', 'FTC']; // not normally listed
const NOT_ENCODED = 'Not encoded';

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;
const WHITESPACE = /[\s\u200B-\u200D\u2060]+/g; // includes zero-width characters
const DASHES = /[\u2010-\u2015\u2212]/g; // typographic dashes, often from Word or PDFs

const CIN_SHAPE = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
const LLPIN_SHAPE = /^[A-Z]{3}-?\d{4}$/;
const LIST_NUMBER = /^\s*(?:\d{1,6}[.)]|\(\d{1,6}\))\s*/; // "1." "1)" "(1)"
const LABEL = /^\s*(?:CIN|LLPIN)(?:\s*(?:NO|NUMBER)\b\.?)?(?:\s*[:=-]\s*|\s+|(?=[LU]\d{4}))/i;
const LLPIN_STARTING_CIN = /^CIN-?[A-Z\d]{4}$/; // CIN-1234 is a possible LLPIN, not a label
const TRAILING_PUNCTUATION = /[\s,;.]/;
const GSTIN_SHAPE = /^(?:GST(?:IN)?:?)?\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]{3}$/; // state code + PAN + 3 more
const CIN_RUNS = /^([A-Z]+)(\d+)([A-Z]+)(\d+)([A-Z]+)(\d+)$/;

const CIN_FIELDS = [
  { key: 'listing', name: 'listing status', start: 1, end: 1, kind: 'letter' },
  { key: 'industry', name: 'industry code', start: 2, end: 6, kind: 'digit' },
  { key: 'state', name: 'state code', start: 7, end: 8, kind: 'letter' },
  { key: 'year', name: 'incorporation year', start: 9, end: 12, kind: 'digit' },
  { key: 'companyClass', name: 'company class', start: 13, end: 15, kind: 'letter' },
  { key: 'registrationNumber', name: 'registration number', start: 16, end: 21, kind: 'digit' },
];

const LLPIN_FIELDS = [
  { key: 'letters', name: 'LLPIN letters', start: 1, end: 3, kind: 'letter' },
  { key: 'digits', name: 'LLPIN digits', start: 4, end: 7, kind: 'digit' },
];

const LOOKALIKE_DIGITS = { O: '0', I: '1', L: '1' };
const LOOKALIKE_LETTERS = { 0: 'O', 1: 'I' };

export function parseIdentifiers(text, currentYear) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  if (!Number.isInteger(currentYear)) throw new TypeError('currentYear must be an integer');

  const lines = text === '' ? [] : text.split(LINE_BREAK);
  const firstLineOf = new Map();
  const entries = [];

  lines.forEach((raw, index) => {
    if (clean(raw) === '') return;

    const line = index + 1;
    const { normalized, type, parts, errors, warnings } = parseLine(raw, currentYear);
    const duplicateOf = firstLineOf.get(normalized) ?? null;
    if (duplicateOf === null) firstLineOf.set(normalized, line);

    const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';
    const segments = splitAtErrors(normalized, errors);
    entries.push({ line, raw, normalized, segments, type, status, parts, errors, warnings, duplicateOf });
  });

  return { summary: summarize(lines.length, entries), entries };
}

function summarize(totalLines, entries) {
  const count = (test) => entries.filter(test).length;
  return {
    totalLines,
    blankLines: totalLines - entries.length,
    entries: entries.length,
    valid: count((e) => e.status === 'valid'),
    warning: count((e) => e.status === 'warning'),
    error: count((e) => e.status === 'error'),
    cin: count((e) => e.type === 'CIN'),
    llpin: count((e) => e.type === 'LLPIN'),
    unknown: count((e) => e.type === 'UNKNOWN'),
    duplicates: count((e) => e.duplicateOf !== null),
  };
}

// Error positions don't count hyphens, so hyphens are never marked.
function splitAtErrors(normalized, errors) {
  const ranges = errors.filter(({ start }) => start !== null);
  if (ranges.length === 0) return [{ text: normalized, isError: false }];

  const segments = [];
  let position = 0;
  for (const character of normalized) {
    if (character !== '-') position += 1;
    const isError = character !== '-' && ranges.some(({ start, end }) => position >= start && position <= end);
    const last = segments.at(-1);
    if (last?.isError === isError) last.text += character;
    else segments.push({ text: character, isError });
  }
  return segments;
}

// Removes what lists, labels and CSV files add around a number.
function stripWrapping(raw) {
  let text = raw.replace(/[\u200B-\u200D\u2060]+/g, '').replace(DASHES, '-').replace(LIST_NUMBER, '');

  let end = text.length;
  while (end > 0 && TRAILING_PUNCTUATION.test(text[end - 1])) end -= 1;
  text = text.slice(0, end);

  if (!LLPIN_STARTING_CIN.test(clean(text))) text = text.replace(LABEL, '');
  // If nothing is left, keep the line as it was so it is reported, not skipped.
  return text === '' ? raw : text;
}

function clean(value) {
  return upper(value.replace(WHITESPACE, '').replace(DASHES, '-'));
}

// ASCII only: full Unicode upper-casing can change a string's length.
function upper(value) {
  return value.replace(/[a-z]+/g, (letters) => letters.toUpperCase());
}

function parseLine(raw, currentYear) {
  const text = stripWrapping(raw);
  const cleaned = clean(text);
  const isWholeNumber = isIdentifier(cleaned);
  const idCount = isWholeNumber ? 1 : countIdentifiers(text);

  if (idCount > 1) {
    return unknown(cleaned, 'MULTIPLE_IDS', 'More than one number on this line. Put one per line.');
  }
  if (!isWholeNumber && text.trim().includes('\t')) {
    return unknown(raw.trim(), 'SPREADSHEET_ROW', 'This looks like a spreadsheet row with several columns. Paste only the CIN or LLPIN column.');
  }
  if (!isWholeNumber && idCount === 1) {
    return unknown(raw.trim(), 'EXTRA_TEXT', 'There is other text on this line. Keep only the CIN or LLPIN.');
  }
  if (GSTIN_SHAPE.test(cleaned)) {
    return unknown(cleaned, 'GSTIN_NOT_SUPPORTED', 'This looks like a GSTIN (GST number), not a CIN or LLPIN.');
  }

  const compact = cleaned.replaceAll('-', '');
  if (looksLikeCin(compact)) return parseCin(compact, currentYear);
  if (/^F\d{5}$/.test(compact)) {
    return unknown(cleaned, 'FCRN_NOT_SUPPORTED', 'This looks like a foreign company number (FCRN), which is not supported.');
  }
  if (looksLikeLlpin(cleaned, compact)) return parseLlpin(cleaned, compact);
  return unknown(cleaned, 'UNRECOGNISED', 'Not recognised as a CIN (21 characters) or an LLPIN (3 letters and 4 digits).');
}

function unknown(normalized, code, message) {
  return { normalized, type: 'UNKNOWN', parts: null, errors: [issue(code, message)], warnings: [] };
}

function isIdentifier(cleaned) {
  return CIN_SHAPE.test(cleaned.replaceAll('-', '')) || LLPIN_SHAPE.test(cleaned);
}

function countIdentifiers(text) {
  return text.split(/[\s,;|]+/).filter((token) => isIdentifier(clean(token))).length;
}

function looksLikeCin(compact) {
  const digitCount = compact.replace(/\D/g, '').length;
  return (compact.length >= 15 && digitCount >= 6) || (compact.length > 8 && /^[LU]\d{4}/.test(compact));
}

function looksLikeLlpin(cleaned, compact) {
  if (/^[A-Z]{3}-.{4}$/.test(cleaned)) return true;
  const startsWithLetters = compact.slice(0, 3).replace(/[^A-Z]/g, '').length >= 2;
  return compact.length >= 5 && compact.length <= 9 && startsWithLetters && /\d/.test(compact);
}

// --- CIN ---

function parseCin(cin, currentYear) {
  const result = { normalized: cin, type: 'CIN', parts: null, errors: [], warnings: [] };
  const length = Array.from(cin).length;
  if (length !== CIN_LENGTH) {
    result.errors.push(cinLengthError(cin, length));
    return result;
  }

  const { values, errors } = checkCharacters(cin, CIN_FIELDS);
  const wellFormed = (key) => !errors.some((e) => e.field === key);
  result.errors = errors.map(({ field, ...rest }) => rest);
  result.parts = {
    listing: decodeListing(values.listing, wellFormed('listing'), result.errors),
    industry: decodeIndustry(values.industry, wellFormed('industry')),
    state: decodeState(values.state, wellFormed('state'), result.errors),
    year: part(values.year, wellFormed('year') ? values.year : null),
    companyClass: decodeClass(values.companyClass, wellFormed('companyClass'), result.errors),
    registrationNumber: part(
      values.registrationNumber,
      wellFormed('registrationNumber') ? values.registrationNumber : null,
    ),
  };
  result.errors.sort((a, b) => a.start - b.start);
  result.warnings = crossCheck(values, wellFormed('year'), currentYear);
  return result;
}

function cinLengthError(cin, length) {
  const message = `${length} characters, expected ${CIN_LENGTH}`;
  const runs = CIN_RUNS.exec(cin);
  if (runs) {
    // Letters and digits alternate correctly, so the wrong-sized field can be named.
    let start = 1;
    const wrong = [];
    CIN_FIELDS.forEach((field, i) => {
      const found = runs[i + 1].length;
      const expected = field.end - field.start + 1;
      if (found !== expected) wrong.push({ field, found, expected, start, end: start + found - 1 });
      start += found;
    });
    if (wrong.length === 1) {
      const { field, found, expected, start: from, end: to } = wrong[0];
      const unit = plural(found, field.kind);
      return issue('WRONG_LENGTH', `${message}: the ${field.name} has ${found} ${unit} instead of ${expected}.`, from, to);
    }
  }
  return issue('WRONG_LENGTH', `${message}.`);
}

function decodeListing(value, wellFormed, errors) {
  const label = { L: 'Listed', U: 'Unlisted' }[value] ?? null;
  if (wellFormed && label === null) {
    errors.push(issue('BAD_LISTING', `Position 1: "${value}" isn't a listing status. Expected L or U.`, 1, 1));
  }
  return part(value, label);
}

function decodeIndustry(value, wellFormed) {
  if (!wellFormed) return { ...part(value, null), division: null, readings: [] };
  if (value === DIVERSIFIED_CODE) return { ...part(value, 'Diversified company'), division: null, readings: [] };

  const division = value.slice(0, 2);
  const readings = NIC_EDITIONS
    .filter(({ divisions }) => divisions.has(division))
    .map(({ edition, divisions }) => ({ edition, title: divisions.get(division) }));
  const label = readings.length === 0 ? 'Unknown industry division'
    : readings.length === 1 ? readings[0].title
      : 'Depends on NIC edition';
  return { ...part(value, label), division, readings };
}

function decodeState(value, wellFormed, errors) {
  const state = STATES.get(value);
  if (wellFormed && !state) {
    errors.push(unknownCode('UNKNOWN_STATE', value, 'state code', STATE_HINTS, 7, 8));
  }
  return { ...part(value, state?.name ?? null), office: state?.office ?? null };
}

function decodeClass(value, wellFormed, errors) {
  const companyClass = COMPANY_CLASSES.get(value);
  if (wellFormed && !companyClass) {
    errors.push(unknownCode('UNKNOWN_CLASS', value, 'company class', CLASS_HINTS, 13, 15));
  }
  return { ...part(value, companyClass?.label ?? null), note: companyClass?.note ?? null };
}

function unknownCode(code, value, name, hints, start, end) {
  const hint = hints.has(value) ? ` ${hints.get(value)}.` : '';
  return issue(code, `Positions ${start}–${end}: "${value}" isn't a known ${name}.${hint}`, start, end);
}

function crossCheck(values, yearIsNumeric, currentYear) {
  const warnings = [];
  const year = yearIsNumeric ? Number(values.year) : null;

  if (year !== null && year > currentYear) {
    warnings.push(issue('FUTURE_YEAR', `Incorporation year ${values.year} is in the future.`, 9, 12));
  }
  if (year !== null && year < EARLIEST_EXPECTED_YEAR) {
    warnings.push(issue('VERY_OLD_YEAR', `Incorporation year ${values.year} is before ${EARLIEST_EXPECTED_YEAR}. Please check it.`, 9, 12));
  }
  if (values.companyClass === 'OPC' && year !== null && year < OPC_FIRST_YEAR) {
    warnings.push(issue(
      'OPC_BEFORE_2014',
      `One Person Companies began in April 2014, but the year is ${values.year}. It may be an older company that converted.`,
      9, 15,
    ));
  }
  if (values.listing === 'L' && PRIVATE_CLASSES.includes(values.companyClass)) {
    warnings.push(issue('LISTED_PRIVATE', `Marked as listed, but ${values.companyClass} companies aren't normally listed.`));
  }
  if (values.registrationNumber === '000000') {
    warnings.push(issue('ZERO_REGISTRATION_NUMBER', 'Registration number 000000 is unlikely to be real. Please check it.', 16, 21));
  }
  return warnings;
}

// --- LLPIN ---

function parseLlpin(cleaned, compact) {
  const result = { normalized: cleaned, type: 'LLPIN', parts: null, errors: [], warnings: [] };
  const length = Array.from(compact).length;
  if (length !== LLPIN_LENGTH) {
    result.errors.push(issue('WRONG_LENGTH', `${length} characters, expected ${LLPIN_LENGTH} (3 letters and 4 digits, not counting the hyphen).`));
    return result;
  }

  const { errors } = checkCharacters(compact, LLPIN_FIELDS);
  result.errors = errors.map(({ field, ...rest }) => rest);
  if (cleaned.includes('-') && !/^[^-]{3}-[^-]{4}$/.test(cleaned)) {
    result.errors.push(issue('MISPLACED_HYPHEN', 'The hyphen belongs after the first 3 letters, as in AAA-1234.'));
  }
  if (result.errors.length > 0) return result;

  result.normalized = `${compact.slice(0, 3)}-${compact.slice(3)}`;
  const notEncoded = () => part(null, NOT_ENCODED, false);
  result.parts = {
    listing: notEncoded(),
    industry: { ...notEncoded(), division: null, readings: [] },
    state: { ...notEncoded(), office: null },
    year: notEncoded(),
    companyClass: { ...notEncoded(), note: null },
    registrationNumber: part(result.normalized, result.normalized),
  };
  return result;
}

// --- Shared helpers ---

function checkCharacters(id, fields) {
  const characters = Array.from(id);
  const values = {};
  const errors = [];
  for (const { key, name, start, end, kind } of fields) {
    const found = characters.slice(start - 1, end);
    values[key] = found.join('');
    found.forEach((character, i) => {
      const matches = kind === 'digit' ? /^\d$/ : /^[A-Z]$/;
      if (!matches.test(character)) {
        errors.push({ field: key, ...characterError(character, start + i, name, kind) });
      }
    });
  }
  return { values, errors };
}

function characterError(character, position, fieldName, kind) {
  const lookalike = (kind === 'digit' ? LOOKALIKE_DIGITS : LOOKALIKE_LETTERS)[character];
  const found = /[A-Z]/.test(character) ? `letter ${character}`
    : /\d/.test(character) ? `digit ${character}`
      : `"${character}"`;
  const hint = lookalike === undefined ? '' : ` Did you mean the ${kind} ${lookalike}?`;
  return issue(
    kind === 'digit' ? 'EXPECTED_DIGIT' : 'EXPECTED_LETTER',
    `Position ${position}: found ${found} in the ${fieldName}, expected a ${kind}.${hint}`,
    position, position,
  );
}

function part(value, label, encoded = true) {
  return { value, label, encoded };
}

function issue(code, message, start = null, end = null) {
  return { code, message, start, end };
}

function plural(count, noun) {
  return count === 1 ? noun : `${noun}s`;
}
