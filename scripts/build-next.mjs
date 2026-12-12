import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = process.env.NANO_BANANA_CORE_BUILD === '1';
const target = resolve(process.env.NANO_BANANA_BUILD_DIR ?? (core ? 'dist/ashura-core-next' : 'dist/web-next'));
const out = resolve(root, 'out');
const nextBin = resolve(root, 'node_modules/next/dist/bin/next');

const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: root, stdio: 'inherit', env: process.env });
if (build.status !== 0) process.exit(build.status ?? 1);
if (!existsSync(resolve(out, 'index.html'))) {
  console.error(`Static export is missing ${resolve(out, 'index.html')}`);
  process.exit(1);
}

// Publish the export only after a successful build so the previous bundle stays intact.
const staging = target + '.tmp';
const previous = target + '.previous';
rmSync(staging, { recursive: true, force: true });
rmSync(previous, { recursive: true, force: true });
mkdirSync(dirname(target), { recursive: true });
renameSync(out, staging);
if (existsSync(target)) renameSync(target, previous);
renameSync(staging, target);
rmSync(previous, { recursive: true, force: true });
console.log(`static export: ${target}`);
