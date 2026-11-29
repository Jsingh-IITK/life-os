#!/usr/bin/env node
/**
 * After `expo export -p web`: make asset paths publishable.
 *
 * Expo keeps an asset's source path, so fonts land under
 * assets/__node_modules/.pnpm/.../node_modules/... Static hosts (Netlify among
 * them) do not publish `node_modules` directories, and some skip dot-folders,
 * so every font 404s and the app falls back to Times with blank icons.
 *
 * This renames those path segments (node_modules -> nm, .pnpm -> _pnpm) under
 * dist/assets and rewrites every "/assets/..." URL in the exported files to
 * match. Only URLs under /assets/ are touched.
 *
 * Usage: node scripts/web-assets-for-hosting.mjs <dist dir>
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const dist = process.argv[2];
if (!dist || !existsSync(join(dist, 'assets'))) {
  console.log('web-assets-for-hosting: no assets directory, nothing to do');
  process.exit(0);
}

const fixSegment = (s) => s.replace(/^(_*)node_modules$/, '$1nm').replace(/^\.pnpm$/, '_pnpm');
const fixPath = (p) => p.split('/').map(fixSegment).join('/');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// 1. Move asset files to their publishable paths.
const assetsRoot = join(dist, 'assets');
let moved = 0;
for (const file of walk(assetsRoot)) {
  const rel = relative(dist, file).split(sep).join('/');
  const target = fixPath(rel);
  if (target === rel) continue;
  mkdirSync(dirname(join(dist, target)), { recursive: true });
  renameSync(file, join(dist, target));
  moved += 1;
}
// Remove the now-empty original directories.
for (const name of readdirSync(assetsRoot)) {
  const full = join(assetsRoot, name);
  if (fixSegment(name) !== name && statSync(full).isDirectory() && walk(full).length === 0) {
    rmSync(full, { recursive: true });
  }
}

// 2. Rewrite references in the exported code and pages.
let rewritten = 0;
for (const file of walk(dist)) {
  if (!/\.(js|html|css|json|map)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  const next = text.replace(/\/assets\/[^"'`\s)?#]+/g, (url) => fixPath(url));
  if (next !== text) {
    writeFileSync(file, next);
    rewritten += 1;
  }
}

console.log(`web-assets-for-hosting: moved ${moved} assets, rewrote ${rewritten} files`);
