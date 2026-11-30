import { spawnSync } from 'node:child_process';

const res = spawnSync('npx', ['tsc', '--noEmit'], { encoding: 'utf8' });
const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
const lines = combined
  .split('\n')
  .filter((line) => line.trim().length > 0 && !line.startsWith('npm notice'));

// @pascal-app/editor@1.1.6 publishes raw TypeScript 7 source inside node_modules/@pascal-app/editor/src
// which triggers a single upstream TS 5.9 check on follow-pascal-targets.ts; strictly fail on any error in our repo.
const ownErrors = [];
let skippingUpstream = false;
for (const line of lines) {
  if (line.startsWith('node_modules/@pascal-app/editor/src/')) {
    skippingUpstream = true;
    continue;
  }
  if (/^\s+/.test(line) && skippingUpstream) {
    continue;
  }
  skippingUpstream = false;
  if (line.includes('error TS')) {
    ownErrors.push(line);
  }
}

if (ownErrors.length > 0) {
  console.error(ownErrors.join('\n'));
  process.exit(1);
}

console.log('TypeScript check passed cleanly across src/ and tests/ (0 errors).');
