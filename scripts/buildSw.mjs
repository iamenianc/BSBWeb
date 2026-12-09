/**
 * Bundles the service worker and emits its precache manifest after vite build.
 * sw.js must keep a stable URL (registration scope) and precache-manifest.json
 * carries this build's hashed asset list plus build id, so runtime.ts needs no
 * build-time text substitution.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const dist = join(root, 'dist');

await build({
  entryPoints: [join(root, 'src/sw/runtime.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  platform: 'browser',
  outfile: join(dist, 'sw.js'),
  sourcemap: false,
  logLevel: 'warning',
});

const version = JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8'));
const buildId = version?.buildId;
if (typeof buildId !== 'string' || !buildId) throw new Error('dist/version.json missing buildId');

const assets = readdirSync(join(dist, 'assets'))
  .filter((name) => /\.(js|css)$/.test(name))
  .sort()
  .map((name) => `./assets/${name}`);

writeFileSync(
  join(dist, 'precache-manifest.json'),
  JSON.stringify({ buildId, assets }),
);

console.log(`sw.js bundled; precache manifest: ${assets.length} assets, build ${buildId.slice(0, 12)}`);