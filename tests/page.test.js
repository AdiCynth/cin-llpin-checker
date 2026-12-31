import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [html, css, ui, parser] = await Promise.all(['index.html', 'styles.css', 'src/ui.js', 'src/parser.js'].map(read));

test('never uses the word "verified"', () => {
  for (const source of [html, css, ui, parser]) assert.doesNotMatch(source, /verified/i);
});

test('the only outside address is the MCA link', () => {
  const addresses = [html, css, ui].join('\n').match(/(https?:)?\/\/[a-z0-9-]+\.[^\s"')]+/gi);
  assert.deepEqual(addresses, ['https://www.mca.gov.in/']);
});

test('the content security policy blocks requests by default', () => {
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /connect-src|unsafe-inline/);
});

test('the page says what "valid" does and does not mean', () => {
  assert.match(html, /Valid means the format is right/);
  assert.match(html, /does not confirm that the company or LLP exists/);
});

test('every local path is relative and matches a real file, including its case', async () => {
  const references = [
    ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, path]) => ['', path]),
    ...[...ui.matchAll(/from '([^']+)'/g), ...parser.matchAll(/from '([^']+)'/g)].map(([, path]) => ['src/', path]),
  ].filter(([, path]) => !/^(https:|data:)/.test(path));
  assert.equal(references.length, 6);

  for (const [folder, path] of references) {
    assert.doesNotMatch(path, /^\//, `${path} would break on a GitHub Pages subpath`);
    const file = new URL(folder + path, new URL('../', import.meta.url));
    const siblings = await readdir(new URL('.', file));
    // Checked by name because Windows ignores case but GitHub Pages doesn't.
    assert.ok(siblings.includes(file.pathname.split('/').at(-1)), `${path} not found`);
  }
});
