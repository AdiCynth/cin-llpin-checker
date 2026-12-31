// Renders the result of parseIdentifiers(). All CIN/LLPIN rules and character
// positions live in parser.js; this file only displays what it returns.
// Pasted text is only ever added as text nodes, never as HTML.

import { parseIdentifiers } from './parser.js';

const PAGE_SIZE = 50;
const MAX_SHOWN_LENGTH = 80;
const TEXT_CHANGED = 'The text has changed. Check again to update these results.';

const STATUS_LABELS = { valid: 'Valid format', warning: 'Warning', error: 'Error' };
const TYPE_LABELS = { CIN: 'CIN', LLPIN: 'LLPIN', UNKNOWN: 'Not recognised' };

const FILTERS = [
  { id: 'all', label: 'All', matches: () => true },
  { id: 'issues', label: 'Errors and warnings', matches: (entry) => entry.status !== 'valid' },
  { id: 'error', label: 'Errors', matches: (entry) => entry.status === 'error' },
  { id: 'warning', label: 'Warnings', matches: (entry) => entry.status === 'warning' },
];

// Made-up numbers covering each kind of result.
const SAMPLE = [
  'U72200KA2015PTC123456',
  'L00000MH1990PLC234567',
  'AAB-1234',
  'aac5678',
  'U62013PN2021OPC345678',
  'U72200XX2015PTC456789',
  'U722O0TN2018PTC567890',
  'U7220KA2015PTC123456',
  'L74999DL2012PTC678901',
  'U85100GJ2010OPC789012',
  'U72200KA2015PTC123456',
].join('\n');

const $ = (id) => document.getElementById(id);
const input = $('input');
const checkButton = $('check');
const formatCount = (n) => n.toLocaleString('en-IN');

const state = { entries: [], shown: [], filter: 'all', page: 0, checkedText: '' };

// --- Events ---

$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  check();
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    check();
  }
});

input.addEventListener('input', () => {
  if (state.entries.length === 0) return;
  setStatus(input.value === state.checkedText ? '' : TEXT_CHANGED);
});

$('sample').addEventListener('click', () => {
  const hasOwnText = input.value.trim() !== '' && input.value !== SAMPLE;
  if (hasOwnText && !window.confirm('Replace the text you entered with sample data?')) return;
  input.value = SAMPLE;
  check();
});

$('clear').addEventListener('click', () => {
  input.value = '';
  showEmpty();
  input.focus();
});

$('filters').addEventListener('change', (event) => {
  state.filter = event.target.value;
  applyFilter();
});

$('previous').addEventListener('click', () => goToPage(state.page - 1));
$('next').addEventListener('click', () => goToPage(state.page + 1));
$('copy').addEventListener('click', copyResults);

// --- Checking ---

function check() {
  if (checkButton.disabled) return;
  const text = input.value;
  checkButton.disabled = true;
  setStatus('Checking…');

  // The pauses let the browser paint: first "Checking…", then the counts, then the results.
  setTimeout(() => {
    try {
      const { summary, entries } = parseIdentifiers(text, currentYearInIndia());
      if (entries.length === 0) {
        showEmpty();
        revealResults();
        return;
      }
      Object.assign(state, { entries, filter: 'all', checkedText: text });
      $('empty').hidden = true;
      $('results').hidden = false;
      $('entries').replaceChildren();
      renderSummary(summary);
      renderFilters(summary);
      setStatus(input.value === text ? `Checked ${formatCount(entries.length)} ${entries.length === 1 ? 'number' : 'numbers'}.` : TEXT_CHANGED);
      revealResults();
      setTimeout(applyFilter, 0);
    } finally {
      checkButton.disabled = false;
    }
  }, 20);
}

function currentYearInIndia() {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date()));
}

function showEmpty() {
  Object.assign(state, { entries: [], shown: [], page: 0, checkedText: '' });
  $('entries').replaceChildren();
  $('results').hidden = true;
  $('empty').hidden = false;
  setStatus('');
}

// On small screens the results start below the fold, so bring them into view.
function revealResults() {
  const title = $('results-title');
  if (title.getBoundingClientRect().top > window.innerHeight * 0.6) title.scrollIntoView();
}

function setStatus(message) {
  $('status').textContent = message;
}

// --- Rendering ---

function renderSummary(summary) {
  const counts = [
    ['Numbers checked', summary.entries],
    ['Valid, no warnings', summary.valid],
    ['Warnings', summary.warning],
    ['Errors', summary.error],
    ['Duplicates', summary.duplicates],
  ];
  $('summary').replaceChildren(
    ...counts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, formatCount(value)))),
  );
}

function renderFilters(summary) {
  const counts = {
    all: summary.entries,
    issues: summary.error + summary.warning,
    error: summary.error,
    warning: summary.warning,
  };
  const options = FILTERS.map(({ id, label }) => {
    const radio = el('input', { type: 'radio', name: 'filter', value: id });
    radio.checked = id === state.filter;
    return el('label', {}, radio, el('span', {}, `${label} (${formatCount(counts[id])})`));
  });
  $('filters').replaceChildren(el('legend', {}, 'Show'), ...options);
}

function applyFilter() {
  const { matches } = FILTERS.find(({ id }) => id === state.filter);
  state.shown = state.entries.filter(matches);
  state.page = 0;
  renderPage();
}

function goToPage(page) {
  state.page = page;
  renderPage();
  $('results-title').focus({ preventScroll: true });
  $('range').scrollIntoView();
}

function renderPage() {
  const total = state.shown.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = state.page * PAGE_SIZE;
  const visible = state.shown.slice(start, start + PAGE_SIZE);

  $('entries').replaceChildren(...visible.map(renderEntry));
  $('range').textContent = total === 0
    ? 'Nothing to show for this filter.'
    : `Showing ${formatCount(start + 1)}–${formatCount(start + visible.length)} of ${formatCount(total)}`;
  $('copy').disabled = total === 0;
  $('pager').hidden = pageCount === 1;
  $('page-label').textContent = `Page ${formatCount(state.page + 1)} of ${formatCount(pageCount)}`;
  $('previous').disabled = state.page === 0;
  $('next').disabled = state.page === pageCount - 1;
}

function renderEntry(entry) {
  const head = el('div', { class: 'entry-head' },
    el('div', { class: 'entry-meta' },
      el('span', {}, `Line ${formatCount(entry.line)} · ${TYPE_LABELS[entry.type]}`),
      el('span', { class: `badge ${entry.status}` }, STATUS_LABELS[entry.status])),
    el('div', { class: 'number' }, ...renderSegments(entry.segments)));

  if (entry.raw.trim() !== entry.normalized) {
    head.append(el('div', { class: 'aside' }, `Pasted as: ${shorten(entry.raw.trim())}`));
  }
  if (entry.duplicateOf !== null) {
    head.append(el('div', { class: 'aside' }, `Duplicate of line ${formatCount(entry.duplicateOf)}`));
  }

  const item = el('li', { class: 'entry' }, head);
  const issues = [
    ...entry.errors.map(({ message }) => el('li', { class: 'error' }, message)),
    ...entry.warnings.map(({ message }) => el('li', { class: 'warning' }, message)),
  ];
  if (issues.length > 0) item.append(el('ul', { class: 'issues' }, ...issues));
  if (entry.parts) item.append(renderFields(entry.parts));
  return item;
}

function renderFields(parts) {
  const field = (name, ...content) => el('div', {}, el('dt', {}, name), el('dd', {}, ...content));
  return el('dl', { class: 'fields' },
    field('Listing', ...describe(parts.listing)),
    field('Industry', ...describeIndustry(parts.industry)),
    field('State', ...describe(parts.state, parts.state.office && `Registrar office: ${parts.state.office}`)),
    field('Year', ...describe(parts.year)),
    field('Class', ...describe(parts.companyClass, parts.companyClass.note)),
    field('Number', ...describe(parts.registrationNumber)));
}

function describe(part, detail) {
  if (!part.encoded) return [el('span', { class: 'quiet' }, part.label)];
  const content = [el('span', { class: 'code' }, part.value)];
  if (part.label === null) content.push(el('span', { class: 'detail' }, 'Not recognised'));
  else if (part.label !== part.value) content.push(' ', part.label);
  if (detail) content.push(el('span', { class: 'detail' }, detail));
  return content;
}

function describeIndustry(industry) {
  if (industry.readings.length === 0) return describe(industry);
  return [
    el('span', { class: 'code' }, industry.value),
    ...industry.readings.map(({ edition, title }) => el('span', { class: 'detail' }, `${edition}: ${title}`)),
  ];
}

function renderSegments(segments) {
  const nodes = [];
  let room = MAX_SHOWN_LENGTH;
  for (const { text, isError } of segments) {
    const shown = shorten(text, room);
    nodes.push(isError ? el('mark', {}, shown) : shown);
    room -= text.length;
    if (room <= 0) break;
  }
  return nodes;
}

function shorten(text, limit = MAX_SHOWN_LENGTH) {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`;
}

function el(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// --- Copying ---

async function copyResults() {
  const count = state.shown.length;
  const copied = await writeClipboard(toTable(state.shown));
  setStatus(copied
    ? `Copied ${formatCount(count)} ${count === 1 ? 'row' : 'rows'}. You can paste into Excel or Google Sheets.`
    : 'Your browser blocked copying. Please allow clipboard access and try again.');
}

// Tab-separated, so it pastes into spreadsheet columns.
function toTable(entries) {
  const header = ['Line', 'Number', 'Type', 'Format result', 'Listing', 'Industry', 'State', 'Year', 'Class', 'Issues', 'Duplicate of line'];
  const rows = entries.map((entry) => {
    const { parts } = entry;
    return [
      entry.line,
      entry.normalized,
      TYPE_LABELS[entry.type],
      STATUS_LABELS[entry.status],
      ...(parts
        ? [plain(parts.listing), plainIndustry(parts.industry), plain(parts.state), plain(parts.year), plain(parts.companyClass)]
        : ['', '', '', '', '']),
      [...entry.errors, ...entry.warnings].map(({ message }) => message).join(' '),
      entry.duplicateOf ?? '',
    ];
  });
  return [header, ...rows].map((row) => row.map(toCell).join('\t')).join('\r\n');
}

function plain({ value, label, encoded }) {
  if (!encoded || value === label) return label;
  return `${value}: ${label ?? 'Not recognised'}`;
}

function plainIndustry(industry) {
  if (industry.readings.length === 0) return plain(industry);
  return `${industry.value}: ${industry.readings.map(({ edition, title }) => `${title} (${edition})`).join(' / ')}`;
}

// The leading apostrophe stops spreadsheets running pasted text as a formula.
function toCell(value) {
  const text = String(value).replace(/[\t\r\n]+/g, ' ');
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithSelection(text);
  }
}

// For browsers without the Clipboard API, or pages not served over HTTPS.
function copyWithSelection(text) {
  const holder = document.createElement('textarea');
  holder.value = text;
  holder.readOnly = true;
  document.body.append(holder);
  holder.select();
  const copied = document.execCommand('copy');
  holder.remove();
  $('copy').focus();
  return copied;
}
