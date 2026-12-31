import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIdentifiers } from '../src/parser.js';
import { STATES } from '../src/data/states.js';
import { COMPANY_CLASSES } from '../src/data/classes.js';

const YEAR = 2026;
const CIN = 'U72200KA2015PTC123456'; // made up

const parse = (text, year = YEAR) => parseIdentifiers(text, year);
const one = (text, year = YEAR) => {
  const { entries } = parse(text, year);
  assert.equal(entries.length, 1);
  return entries[0];
};
const codes = (issues) => issues.map((i) => i.code);

describe('valid CIN', () => {
  test('decodes every field', () => {
    const entry = one(CIN);
    assert.equal(entry.type, 'CIN');
    assert.equal(entry.status, 'valid');
    assert.deepEqual(entry.errors, []);
    assert.deepEqual(entry.warnings, []);
    assert.equal(entry.parts.listing.label, 'Unlisted');
    assert.equal(entry.parts.industry.value, '72200');
    assert.equal(entry.parts.state.label, 'Karnataka');
    assert.equal(entry.parts.year.value, '2015');
    assert.equal(entry.parts.companyClass.label, 'Private limited company');
    assert.equal(entry.parts.registrationNumber.value, '123456');
  });

  test('accepts published CINs of well-known companies', () => {
    for (const cin of ['L17110MH1973PLC019786', 'L85110KA1981PLC013115']) {
      assert.equal(one(cin).status, 'valid', cin);
      assert.equal(one(cin).parts.listing.label, 'Listed');
    }
  });

  test('gives both industry readings when NIC editions differ', () => {
    const { industry } = one(CIN).parts;
    assert.equal(industry.division, '72');
    assert.equal(industry.label, 'Depends on NIC edition');
    assert.deepEqual(industry.readings, [
      { edition: 'NIC 1998/2004', title: 'Computer and related activities' },
      { edition: 'NIC 2008', title: 'Scientific research and development' },
    ]);
  });

  test('names the edition when only one has the division', () => {
    const { industry } = one('U67190KA2015PTC123456').parts;
    assert.equal(industry.label, 'Activities auxiliary to financial intermediation');
    assert.deepEqual(industry.readings.map((r) => r.edition), ['NIC 1998/2004']);
  });

  test('00000 means a diversified company', () => {
    const entry = one('L00000MH1990PLC123456');
    assert.equal(entry.status, 'valid');
    assert.equal(entry.parts.industry.label, 'Diversified company');
  });

  test('an unlisted industry division is labelled, not rejected', () => {
    const entry = one('U04000KA2015PTC123456');
    assert.equal(entry.status, 'valid');
    assert.equal(entry.parts.industry.label, 'Unknown industry division');
  });

  test('shows the registrar office for office-specific codes', () => {
    const { state } = one('U72200PN2021PTC123456').parts;
    assert.equal(state.label, 'Maharashtra');
    assert.equal(state.office, 'Pune');
  });

  test('explains the disputed FLC meaning', () => {
    assert.match(one('U72200KA2015FLC123456').parts.companyClass.note, /disagree/);
  });
});

describe('code tables', () => {
  test('accepts exactly the 47 agreed state codes', () => {
    const agreed = ('AN AP AR AS BR CH CT DD DL DN GA GJ HP HR JH JK KA KL LD MH ML MN MP MZ NL OR PB PY RJ SK '
      + 'TN TR UP UR WB TG TS OD UT LH PN TZ DC MR ME UW WR').split(' ');
    assert.equal(agreed.length, 47);
    assert.deepEqual([...STATES.keys()].sort(), agreed.sort());
    for (const code of agreed) assert.equal(one(`U72200${code}2015PTC123456`).status, 'valid', code);
  });

  test('accepts exactly the 12 agreed class codes', () => {
    const agreed = 'PTC PLC OPC NPL GOI SGC FTC FLC GAP GAT ULL ULT'.split(' ');
    assert.deepEqual([...COMPANY_CLASSES.keys()].sort(), agreed.sort());
    for (const code of agreed) assert.equal(one(`U72200KA2015${code}123456`).status, 'valid', code);
  });
});

describe('LLPIN', () => {
  test('is valid with or without a hyphen, and displayed with one', () => {
    for (const text of ['AAB-1234', 'AAB1234', 'aab-1234', ' AAB 1234 ', 'AAB – 1234', 'AAB\u20111234']) {
      const entry = one(text);
      assert.equal(entry.type, 'LLPIN', text);
      assert.equal(entry.status, 'valid', text);
      assert.equal(entry.normalized, 'AAB-1234', text);
      assert.equal(entry.raw, text);
    }
  });

  test('says "Not encoded" for listing, industry, state, year and class', () => {
    const { parts } = one('AAB-1234');
    for (const key of ['listing', 'industry', 'state', 'year', 'companyClass']) {
      assert.equal(parts[key].label, 'Not encoded', key);
      assert.equal(parts[key].encoded, false, key);
      assert.equal(parts[key].value, null, key);
    }
    assert.equal(parts.registrationNumber.value, 'AAB-1234');
  });

  test('has the same part names as a CIN', () => {
    assert.deepEqual(Object.keys(one('AAB-1234').parts), Object.keys(one(CIN).parts));
  });

  test('allows I and O in the letters', () => {
    assert.equal(one('AIO-1234').status, 'valid');
  });

  test('flags letter O in the digits without fixing it', () => {
    for (const text of ['AAB-12O4', 'AAB12O4']) {
      const entry = one(text);
      assert.equal(entry.type, 'LLPIN');
      assert.equal(entry.status, 'error');
      assert.equal(entry.normalized, text);
      assert.equal(entry.errors[0].start, 6);
      assert.match(entry.errors[0].message, /letter O.*Did you mean the digit 0/);
    }
  });

  test('rejects wrong lengths', () => {
    for (const text of ['AAB-123', 'AAB-12345']) {
      assert.equal(one(text).type, 'LLPIN');
      assert.deepEqual(codes(one(text).errors), ['WRONG_LENGTH'], text);
    }
  });

  test('rejects a misplaced or repeated hyphen', () => {
    for (const text of ['AA-B1234', 'AAB--1234', 'AAB-12-34']) {
      assert.deepEqual(codes(one(text).errors), ['MISPLACED_HYPHEN'], text);
    }
  });
});

describe('unknown codes are errors with positions', () => {
  test('state XX', () => {
    const entry = one('U72200XX2015PTC123456');
    assert.equal(entry.status, 'error');
    assert.deepEqual(entry.errors, [{
      code: 'UNKNOWN_STATE',
      message: 'Positions 7–8: "XX" isn\'t a known state code.',
      start: 7,
      end: 8,
    }]);
    assert.equal(entry.parts.state.label, null);
    assert.equal(entry.parts.companyClass.label, 'Private limited company');
  });

  test('class ABC', () => {
    const entry = one('U72200KA2015ABC123456');
    assert.equal(entry.status, 'error');
    assert.deepEqual(entry.errors, [{
      code: 'UNKNOWN_CLASS',
      message: 'Positions 13–15: "ABC" isn\'t a known company class.',
      start: 13,
      end: 15,
    }]);
  });

  test('common mix-ups get a hint but stay errors', () => {
    for (const [code, hint] of [['CG', 'CT'], ['UK', 'UR or UT'], ['LA', 'LH']]) {
      const entry = one(`U72200${code}2015PTC123456`);
      assert.equal(entry.status, 'error');
      assert.ok(entry.errors[0].message.includes(hint));
    }
    assert.match(one('U72200KA2015SCG123456').errors[0].message, /SGC/);
  });

  test('listing letter other than L or U', () => {
    const [error] = one('X72200KA2015PTC123456').errors;
    assert.equal(error.code, 'BAD_LISTING');
    assert.equal(error.start, 1);
  });

  test('reports every problem, in position order', () => {
    const { errors } = one('X72A00XX2015ABC12345B');
    assert.deepEqual(errors.map((e) => e.start), [1, 4, 7, 13, 21]);
  });
});

describe('highlight segments', () => {
  const marked = (text) => one(text).segments.map(({ text: t, isError }) => (isError ? `[${t}]` : t)).join('');

  test('mark exactly the characters at fault', () => {
    assert.equal(marked(CIN), CIN);
    assert.equal(marked('U72200XX2015PTC123456'), 'U72200[XX]2015PTC123456');
    assert.equal(marked('u72200-xx-2015-abc-123456'), 'U72200[XX]2015[ABC]123456');
    assert.equal(marked('U7220KA2015PTC123456'), 'U[7220]KA2015PTC123456');
  });

  test('skip the hyphen in an LLPIN', () => {
    assert.equal(marked('AAB-12O4'), 'AAB-12[O]4');
    assert.equal(marked('AA1-X234'), 'AA[1]-[X]234');
  });

  test('always join back to the normalized text', () => {
    for (const text of [CIN, 'AAB1234', 'AAB-12O4', 'hello 😀', 'X72A00XX2015ABC12345B']) {
      const entry = one(text);
      assert.equal(entry.segments.map((s) => s.text).join(''), entry.normalized);
    }
  });
});

describe('CIN length', () => {
  test('20 characters names the short field', () => {
    const entry = one('U7220KA2015PTC123456');
    assert.equal(entry.type, 'CIN');
    assert.equal(entry.parts, null);
    assert.deepEqual(entry.errors, [{
      code: 'WRONG_LENGTH',
      message: '20 characters, expected 21: the industry code has 4 digits instead of 5.',
      start: 2,
      end: 5,
    }]);
  });

  test('22 characters names the long field', () => {
    const [error] = one('U72200KA2015PTC1234567').errors;
    assert.equal(error.message, '22 characters, expected 21: the registration number has 7 digits instead of 6.');
    assert.equal(error.start, 16);
    assert.equal(error.end, 22);
  });

  test('gives only the length when the wrong field is unclear', () => {
    const [error] = one('U722O0KA2015PTC12345').errors;
    assert.equal(error.message, '20 characters, expected 21.');
    assert.equal(error.start, null);
  });
});

describe('wrong characters in a CIN', () => {
  test('stray letter in each digit position', () => {
    for (const position of [2, 3, 4, 5, 6, 9, 10, 11, 12, 16, 17, 18, 19, 20, 21]) {
      const text = `${CIN.slice(0, position - 1)}X${CIN.slice(position)}`;
      const entry = one(text);
      assert.equal(entry.type, 'CIN', text);
      assert.deepEqual(codes(entry.errors), ['EXPECTED_DIGIT'], text);
      assert.equal(entry.errors[0].start, position);
    }
  });

  test('letter O for zero is flagged and left as typed', () => {
    const entry = one('U722O0KA2015PTC123456');
    assert.equal(entry.status, 'error');
    assert.equal(entry.normalized, 'U722O0KA2015PTC123456');
    assert.equal(entry.parts.industry.value, '722O0');
    assert.equal(entry.parts.industry.label, null);
    assert.equal(
      entry.errors[0].message,
      'Position 5: found letter O in the industry code, expected a digit. Did you mean the digit 0?',
    );
  });

  test('zero for letter O is flagged once, without an unknown-state error too', () => {
    const { errors } = one('U722000R2015PTC123456');
    assert.deepEqual(codes(errors), ['EXPECTED_LETTER']);
    assert.match(errors[0].message, /Did you mean the letter O/);
  });

  test('a malformed year skips the year checks', () => {
    assert.deepEqual(one('U72200KA2O99PTC123456').warnings, []);
  });
});

describe('cross-checks are warnings', () => {
  const warningsFor = (text, year) => {
    const entry = one(text, year);
    assert.deepEqual(entry.errors, [], text);
    assert.equal(entry.status, entry.warnings.length ? 'warning' : 'valid');
    return codes(entry.warnings);
  };

  test('future year uses the year passed in', () => {
    assert.deepEqual(warningsFor('U72200KA2026PTC123456', 2026), []);
    assert.deepEqual(warningsFor('U72200KA2027PTC123456', 2026), ['FUTURE_YEAR']);
    assert.deepEqual(warningsFor('U72200KA2027PTC123456', 2027), []);
  });

  test('year before 1850', () => {
    assert.deepEqual(warningsFor('U72200WB1850PLC123456'), []);
    assert.deepEqual(warningsFor('U72200WB1849PLC123456'), ['VERY_OLD_YEAR']);
  });

  test('OPC before 2014', () => {
    assert.deepEqual(warningsFor('U72200KA2014OPC123456'), []);
    assert.deepEqual(warningsFor('U72200KA2013OPC123456'), ['OPC_BEFORE_2014']);
  });

  test('listed PTC, OPC or FTC', () => {
    assert.deepEqual(warningsFor('L72200KA2015FTC123456'), ['LISTED_PRIVATE']);
    assert.deepEqual(warningsFor('U72200KA2015FTC123456'), []);
    assert.deepEqual(warningsFor('L72200KA2015PTC123456'), ['LISTED_PRIVATE']);
    assert.deepEqual(warningsFor('L72200KA2015OPC123456'), ['LISTED_PRIVATE']);
    assert.deepEqual(warningsFor('L72200KA2015PLC123456'), []);
  });

  test('registration number 000000', () => {
    assert.deepEqual(warningsFor('U72200KA2015PTC000000'), ['ZERO_REGISTRATION_NUMBER']);
    assert.deepEqual(warningsFor('U72200KA2015PTC000001'), []);
    assert.deepEqual(warningsFor('L72200KA2015FTC000000'), ['LISTED_PRIVATE', 'ZERO_REGISTRATION_NUMBER']);
  });

  test('an error outranks a warning, and both are kept', () => {
    const entry = one('L72200XX2015PTC123456');
    assert.equal(entry.status, 'error');
    assert.deepEqual(codes(entry.warnings), ['LISTED_PRIVATE']);
  });
});

describe('messy input', () => {
  test('lowercase, spaces, tabs, hyphens and invisible characters', () => {
    const messy = [
      CIN.toLowerCase(),
      `  ${CIN}\t`,
      'U72200 KA 2015 PTC 123456',
      'U72200\tKA\t2015\tPTC\t123456',
      'U72200-KA-2015-PTC-123456',
      `\uFEFF${CIN}\u200B`,
      `\u00A0${CIN}`,
    ];
    for (const text of messy) {
      const entry = one(text);
      assert.equal(entry.status, 'valid', JSON.stringify(text));
      assert.equal(entry.normalized, CIN);
      assert.equal(entry.raw, text);
    }
  });

  test('Windows, Unix and old Mac line endings give the same result', () => {
    const lines = [CIN, '', 'AAB-1234'];
    const expected = parse(lines.join('\n'));
    assert.deepEqual(parse(lines.join('\r\n')), expected);
    assert.deepEqual(parse(lines.join('\r')), expected);
    assert.equal(expected.entries[0].raw, CIN);
  });

  test('blank lines are skipped but still count in line numbers', () => {
    const { summary, entries } = parse(`\n${CIN}\n   \n\t\nAAB-1234\n`);
    assert.deepEqual(entries.map((e) => e.line), [2, 5]);
    assert.equal(summary.totalLines, 6);
    assert.equal(summary.blankLines, 4);
  });

  test('empty and whitespace-only input', () => {
    assert.deepEqual(parse(''), {
      summary: {
        totalLines: 0, blankLines: 0, entries: 0, valid: 0, warning: 0, error: 0,
        cin: 0, llpin: 0, unknown: 0, duplicates: 0,
      },
      entries: [],
    });
    assert.deepEqual(parse(' \r\n\t\r\n').entries, []);
  });

  test('unrecognised text does not affect other lines', () => {
    const { entries } = parse(`hello\n${CIN}\n<b>😀</b>\n12345`);
    assert.deepEqual(entries.map((e) => e.type), ['UNKNOWN', 'CIN', 'UNKNOWN', 'UNKNOWN']);
    assert.deepEqual(entries.map((e) => e.status), ['error', 'valid', 'error', 'error']);
  });

  test('two numbers on one line', () => {
    for (const text of [`${CIN} AAB-1234`, `${CIN},${CIN}`, 'AAB-1234\tAAB-1235']) {
      assert.deepEqual(codes(one(text).errors), ['MULTIPLE_IDS'], text);
    }
  });

  test('foreign company numbers get their own message', () => {
    assert.deepEqual(codes(one('F01234').errors), ['FCRN_NOT_SUPPORTED']);
  });
});

describe('text pasted around a number', () => {
  const accepts = (texts, normalized) => {
    for (const text of texts) {
      const entry = one(text);
      assert.equal(entry.status, 'valid', JSON.stringify(text));
      assert.equal(entry.normalized, normalized, JSON.stringify(text));
      assert.equal(entry.raw, text);
    }
  };

  test('trailing commas, semicolons and full stops are ignored', () => {
    accepts([`${CIN},`, `${CIN} , `, `${CIN};`, `${CIN}.`, `${CIN},,\t`], CIN);
    accepts(['AAB-1234,', 'aab1234,'], 'AAB-1234');
  });

  test('list numbers are ignored, including the tab Word adds', () => {
    accepts([`1. ${CIN}`, `1.${CIN}`, `12) ${CIN}`, `(3) ${CIN}`, `4999.\t${CIN}`], CIN);
    accepts(['1. AAB-1234', '2)\tAAB1234'], 'AAB-1234');
  });

  test('CIN and LLPIN labels are ignored', () => {
    accepts([
      `CIN: ${CIN}`, `cin:${CIN}`, `CIN ${CIN}`, `CIN - ${CIN}`, `CIN – ${CIN}`, `CIN${CIN}`,
      `CIN No. ${CIN}`, `CIN No.: ${CIN}`, `CIN Number: ${CIN}`, `CIN\t${CIN}`,
    ], CIN);
    accepts(['LLPIN: AAB-1234', 'llpin AAB1234', 'LLPIN-AAB-1234', 'LLPIN No: AAB-1234'], 'AAB-1234');
  });

  test('all of them together', () => {
    accepts([`  7. CIN: ${CIN.toLowerCase()}, `], CIN);
  });

  test('an LLPIN that starts with the letters CIN is not mistaken for a label', () => {
    accepts(['CIN-1234', 'CIN1234', 'CIN 1234', '1. CIN-1234,', 'LLPIN: CIN-1234'], 'CIN-1234');
    assert.equal(one('CIN-12O4').type, 'LLPIN');
  });

  test('error positions refer to the number, not the label', () => {
    const entry = one('1. CIN: U72200XX2015PTC123456,');
    assert.equal(entry.errors[0].start, 7);
    assert.deepEqual(entry.segments.map((s) => s.text), ['U72200', 'XX', '2015PTC123456']);
  });

  test('the same number with and without a label is a duplicate', () => {
    assert.equal(parse(`${CIN}\n1. CIN: ${CIN},`).entries[1].duplicateOf, 1);
  });

  test('a line of only punctuation or a list number is reported, not dropped', () => {
    for (const text of [',', '...', '1.', 'CIN:']) assert.equal(one(text).status, 'error', text);
  });

  const onlyError = (text) => {
    const entry = one(text);
    assert.equal(entry.type, 'UNKNOWN', text);
    assert.equal(entry.errors.length, 1, text);
    return entry.errors[0];
  };

  test('a GSTIN is named as one', () => {
    for (const text of ['29ABCDE1234F1Z5', '29abcde1234f1z5', '29 ABCDE1234F 1Z5,', '1. 29ABCDE1234F1Z5', 'GSTIN: 29ABCDE1234F1Z5']) {
      assert.equal(onlyError(text).code, 'GSTIN_NOT_SUPPORTED', text);
      assert.match(onlyError(text).message, /looks like a GSTIN/);
    }
  });

  test('a spreadsheet row asks for only the number column', () => {
    for (const text of [`Acme Pvt Ltd\t${CIN}`, `1\t${CIN}\tActive`, `${CIN}\tAcme`, 'Acme LLP\tAAB-1234', 'Acme\tMumbai']) {
      assert.equal(onlyError(text).code, 'SPREADSHEET_ROW', text);
      assert.match(onlyError(text).message, /spreadsheet row/);
      assert.equal(one(text).normalized, text);
    }
  });

  test('a stray tab at either end is not a spreadsheet row', () => {
    accepts([`\t${CIN}`, `${CIN}\t\t`], CIN);
  });

  test('a name beside a number gets a clear message', () => {
    for (const text of [`Acme Pvt Ltd ${CIN}`, `Acme, ${CIN}`, `${CIN} (Acme)`]) {
      assert.equal(onlyError(text).code, 'EXTRA_TEXT', text);
    }
  });

  test('very long runs of spaces or commas do not hang', () => {
    const started = performance.now();
    for (const filler of [' ', ',', '\t']) one(`A${filler.repeat(200_000)}B`);
    assert.ok(performance.now() - started < 1000);
  });
});

describe('duplicates', () => {
  test('are flagged, kept, and point to the first occurrence', () => {
    const { summary, entries } = parse([CIN, 'AAB-1234', CIN.toLowerCase(), 'aab1234', CIN].join('\n'));
    assert.equal(entries.length, 5);
    assert.deepEqual(entries.map((e) => e.duplicateOf), [null, null, 1, 2, 1]);
    assert.ok(entries.every((e) => e.status === 'valid'));
    assert.equal(summary.duplicates, 3);
  });

  test('an O/0 typo is not treated as a duplicate', () => {
    assert.equal(parse(`${CIN}\nU722O0KA2015PTC123456`).summary.duplicates, 0);
  });
});

describe('purity', () => {
  test('never reads the clock or randomness, and repeats exactly', (t) => {
    const forbidden = () => { throw new Error('impure call'); };
    t.mock.method(Date, 'now', forbidden);
    t.mock.method(Math, 'random', forbidden);
    const RealDate = globalThis.Date;
    globalThis.Date = forbidden;
    try {
      const text = `${CIN}\nU72200XX2099OPC123456\nAAB-1234`;
      const first = parse(text);
      first.entries[0].parts.state.label = 'changed by caller';
      const second = parse(text);
      assert.equal(second.entries[0].parts.state.label, 'Karnataka');
      assert.deepEqual(parse(text), second);
    } finally {
      globalThis.Date = RealDate;
    }
  });

  test('rejects wrong argument types', () => {
    assert.throws(() => parseIdentifiers(null, YEAR), TypeError);
    assert.throws(() => parseIdentifiers(CIN), TypeError);
    assert.throws(() => parseIdentifiers(CIN, '2026'), TypeError);
  });
});

describe('large input', () => {
  test('5,000 mixed lines are all processed correctly and quickly', () => {
    const lines = Array.from({ length: 5000 }, (_, i) => {
      const serial = String(i + 1).padStart(6, '0');
      switch (i % 5) {
        case 0: return `U72200KA2015PTC${serial}`;
        case 1: return `AAB-${serial.slice(2)}`;
        case 2: return `U72200XX2015PTC${serial}`;
        case 3: return `L72200KA2015PTC${serial}`;
        default: return CIN;
      }
    });
    const started = performance.now();
    const { summary, entries } = parse(lines.join('\r\n'));
    const elapsed = performance.now() - started;

    assert.deepEqual(summary, {
      totalLines: 5000, blankLines: 0, entries: 5000, valid: 3000, warning: 1000, error: 1000,
      cin: 4000, llpin: 1000, unknown: 0, duplicates: 999,
    });
    assert.equal(entries.at(-1).line, 5000);
    // Generous limit: catches runaway slowness without failing on slow machines.
    assert.ok(elapsed < 1000, `took ${elapsed.toFixed(0)} ms`);
  });

  test('one very long line does not hang', () => {
    const started = performance.now();
    assert.equal(one('U1'.repeat(100_000)).status, 'error');
    assert.ok(performance.now() - started < 1000);
  });
});
