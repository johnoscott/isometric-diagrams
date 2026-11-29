// Installs the pinned Chrome for Testing headless shell where scripts/chrome.mjs looks for it: `npm run chrome-install`.
import { execFileSync } from 'node:child_process';
import { SHELL_INSTALLER, SHELL_VERSION, shellCache, shellPath } from './chrome.mjs';

const at = (name, version) => [name, version].join('@');
execFileSync('npx', ['-y', at(SHELL_INSTALLER.name, SHELL_INSTALLER.version), 'install', at('chrome-headless-shell', SHELL_VERSION), '--path', shellCache()], { stdio: 'inherit' });
console.log(`chrome-headless-shell ${SHELL_VERSION}: ${shellPath()}`);
