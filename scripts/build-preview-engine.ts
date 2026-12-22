// Builds the browser copy of the Discovery engine used by the live preview (apps/web/preview/engine/).
// The preview runs the same question selection, duplicate screening and portrait code as the server,
// with type annotations stripped. Usage: node scripts/build-preview-engine.ts <out-dir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(root, 'apps/web/preview/engine');
mkdirSync(out, { recursive: true });
const files: [string, string][] = [
  ['packages/domain/src/discovery.ts', 'domain-discovery.js'],
  ['packages/discovery/src/similarity.ts', 'similarity.js'],
  ['packages/discovery/src/bank.ts', 'bank.js'],
  ['packages/discovery/src/session.ts', 'session.js'],
  ['packages/discovery/src/portrait.ts', 'portrait.js'],
];
for (const [src, dest] of files) {
  const js = stripTypeScriptTypes(readFileSync(join(root, src), 'utf8'), { mode: 'strip' })
    .replace(/from '\.\.\/\.\.\/domain\/src\/discovery\.ts'/g, "from './domain-discovery.js'")
    .replace(/from '\.\/(\w+)\.ts'/g, "from './$1.js'");
  writeFileSync(join(out, dest), `// Generated from ${src} by scripts/build-preview-engine.ts. Do not edit.\n${js}`);
}
console.log(`Preview engine written to ${out}`);
