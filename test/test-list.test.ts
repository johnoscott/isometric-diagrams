// (0.31.0) Every test file is run: each test/*.test.* is named in package.json's npm test (which CI and a release's verification run),
// or left out here with the reason. 0.30.0 shipped three Node tests (settle-pins, drag-keys, move-into) that nothing ran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

/** test files npm test leaves out on purpose, each with why */
export const NOT_IN_NPM_TEST: Record<string, string> = {};

/** the test files (test/*.test.*) a script doesn't name, less those left out on purpose */
export function unlisted(files: readonly string[], script: string, out: Record<string, string> = NOT_IN_NPM_TEST): string[] {
  const named = new Set(script.split(/\s+/).filter(w => w.startsWith('test/')).map(w => w.slice('test/'.length)));
  return files.filter(f => /\.test\.[cm]?[jt]s$/.test(f) && !named.has(f) && !(f in out));
}

test('every test file is in npm test, or left out with a reason', () => {
  const script = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: { test: string } }).scripts.test;
  const files = readdirSync(new URL('.', import.meta.url));
  assert.deepEqual(unlisted(files, script), [], 'add each to npm test (Node or Chrome list), or to NOT_IN_NPM_TEST with why');
  for (const [f, why] of Object.entries(NOT_IN_NPM_TEST)) { assert.ok(files.includes(f), `${f} is left out but isn't there`); assert.ok(why.trim().length > 10, `${f}: a reason`); }
});

test('the check itself: a file not named is caught (a name that only contains it is not enough); one left out with a reason is not', () => {
  assert.deepEqual(unlisted(['a.test.ts', 'b.test.ts', 'c.test.mjs', 'helper.ts'], 'node --test test/a.test.ts test/xb.test.ts'), ['b.test.ts', 'c.test.mjs']);
  assert.deepEqual(unlisted(['a.test.ts', 'b.test.ts'], 'node --test test/a.test.ts', { 'b.test.ts': 'runs by hand only' }), []);
});
