// Which Chrome a headless run gets (scripts/chrome.mjs): CHROME first, then the pinned headless shell, and a full Chrome only as a
// fallback that warns. Node only: nothing here starts a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain JS helper
import { chooseChrome, shellPath, SHELL_VERSION } from '../scripts/chrome.mjs';

const MAC = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', SHELL = '/cache/shell';
const has = (...paths: string[]) => (p: string) => paths.includes(p);

test('CHROME wins over the shell and a full Chrome, and is named', () => {
  const c = chooseChrome({ env: { CHROME: '/x/chrome' }, exists: has(SHELL, MAC), shell: SHELL });
  assert.deepEqual([c.path, c.kind, c.say], ['/x/chrome', 'CHROME', '# chrome: CHROME=/x/chrome']);
});

test('without CHROME the pinned shell is chosen over a full Chrome', () => {
  const c = chooseChrome({ env: {}, exists: has(SHELL, MAC), shell: SHELL });
  assert.deepEqual([c.path, c.kind, c.say], [SHELL, 'headless-shell', `# chrome: headless-shell ${SHELL_VERSION}`]);
});

test('a full Chrome only when the shell is missing, with a warning that says how to install it', () => {
  const c = chooseChrome({ env: {}, exists: has(MAC), shell: SHELL });
  assert.equal(c.path, MAC);
  assert.equal(c.kind, 'full');
  assert.match(c.say, /WARNING: not the headless shell/);
  assert.match(c.say, /npm run chrome-install/);
});

test('no Chrome at all: the error says how to install the shell', () => {
  assert.throws(() => chooseChrome({ env: {}, exists: has(), shell: SHELL }), /npm run chrome-install/);
});

test('the shell is where @puppeteer/browsers installs it, per platform', () => {
  assert.equal(shellPath('/c', 'darwin', 'arm64'), `/c/chrome-headless-shell/mac_arm-${SHELL_VERSION}/chrome-headless-shell-mac-arm64/chrome-headless-shell`);
  assert.equal(shellPath('/c', 'darwin', 'x64'), `/c/chrome-headless-shell/mac-${SHELL_VERSION}/chrome-headless-shell-mac-x64/chrome-headless-shell`);
  assert.equal(shellPath('/c', 'linux', 'x64'), `/c/chrome-headless-shell/linux-${SHELL_VERSION}/chrome-headless-shell-linux64/chrome-headless-shell`);
});

test('npm run chrome-install runs the installer, which installs the pinned version into the cache chromePath looks in', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts['chrome-install'], 'node scripts/chrome-install.mjs');
  const src = readFileSync(new URL('../scripts/chrome-install.mjs', import.meta.url), 'utf8');
  for (const s of ['SHELL_INSTALLER.name', 'SHELL_INSTALLER.version', "'chrome-headless-shell', SHELL_VERSION", 'shellCache()']) assert.ok(src.includes(s), s);
});
