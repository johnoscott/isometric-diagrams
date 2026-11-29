// Finds the Chrome for headless screenshots and measurements. In order: CHROME=/path; the pinned Chrome for Testing headless shell
// (`npm run chrome-install` puts it in ~/.cache/isodiag-chrome, or ISODIAG_CHROME_CACHE); and only then a full Chrome or Chromium, with a
// warning. Full Chrome on a Mac runs a GPU process and windows that WindowServer keeps memory for after each run (29 Nov 2026: +270 to
// 350 MB a run, never given back); the shell is one process and leaves it flat. The choice is said once per process, on stderr.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

/** the pinned shell: the one version every workstation and CI run with, installed by `npm run chrome-install` */
export const SHELL_VERSION = '158.0.8127.88';
/** the installer that puts it there, and its version (kept apart: joined, a name and a version read like an address) */
export const SHELL_INSTALLER = { name: '@puppeteer/browsers', version: '3.2.7' };
/** where `npm run chrome-install` puts it */
export const shellCache = () => process.env.ISODIAG_CHROME_CACHE || join(homedir(), '.cache', 'isodiag-chrome');

/** the pinned shell's binary in the cache, for this platform; whether or not it is there */
export function shellPath(cache = shellCache(), platform = process.platform, arch = process.arch) {
  const [dir, sub, exe] = platform === 'darwin' ? [arch === 'arm64' ? 'mac_arm' : 'mac', arch === 'arm64' ? 'mac-arm64' : 'mac-x64', '']
    : platform === 'win32' ? ['win64', 'win64', '.exe'] : ['linux', 'linux64', ''];
  return join(cache, 'chrome-headless-shell', `${dir}-${SHELL_VERSION}`, `chrome-headless-shell-${sub}`, `chrome-headless-shell${exe}`);
}

const FULL = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

/** which Chrome a run gets, and how it says so: the order above, without looking at the process's own state */
export function chooseChrome({ env = process.env, exists = existsSync, shell = shellPath() } = {}) {
  if (env.CHROME) return { path: env.CHROME, kind: 'CHROME', say: `# chrome: CHROME=${env.CHROME}` };
  if (exists(shell)) return { path: shell, kind: 'headless-shell', say: `# chrome: headless-shell ${SHELL_VERSION}` };
  const full = FULL.find(x => exists(x));
  if (!full) throw new Error(`No Chrome found. Run \`npm run chrome-install\` (the headless shell ${SHELL_VERSION}), or set CHROME=/path/to/chrome.`);
  return { path: full, kind: 'full', say: `# chrome: full Chrome at ${full}. WARNING: not the headless shell ${SHELL_VERSION}; a full Chrome on a Mac leaves WindowServer holding memory after each run. Run \`npm run chrome-install\`, or set CHROME.` };
}

const said = new Set();
export function chromePath() {
  const c = chooseChrome();
  if (!said.has(c.say)) { said.add(c.say); console.error(c.say); }
  return c.path;
}

/**
 * The flags every headless run starts with. Each run gets its own throwaway profile, so runs that overlap (tests in
 * parallel, a screenshot while the editor is open) never share or lock a profile.
 */
export function headless() {
  return ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'isodiag-chrome-'))}`];
}

/**
 * A headless run that ended with an error after it had done its work: on a very busy Mac, Chrome writes the whole page and then fails its
 * own shutdown ("Teardown watchdog expired", exit 2). What it wrote is what is judged: a whole page, to its last tag, counts; anything less,
 * a run that was stopped, or one that never started, is the error it was.
 */
export function printed(e) {
  const code = e?.status ?? e?.code, out = typeof e?.stdout === 'string' ? e.stdout : '';
  if (e?.signal || e?.killed || typeof code !== 'number' || !/<\/html>\s*$/.test(out)) throw e;
  console.error(`# Chrome ended with ${code} after it had printed the page`);
  return out;
}
/** a picture that is whole: to its last chunk */
export function wholePng(file) {
  if (!existsSync(file)) return false;
  const b = readFileSync(file);
  return b.length > 57 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && b.subarray(-8, -4).toString('latin1') === 'IEND';
}
