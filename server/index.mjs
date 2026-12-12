import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { createApp } from './app.mjs';
import { openStore } from './store.mjs';
import { createCodex } from './codex.mjs';
import * as engine from '../prompt-engine/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const hostname = '127.0.0.1';
const port = Number(process.env.STUDIO_PORT ?? 4318);
const coreManaged = process.platform === 'win32' && port === 4319
  && process.env.MOSAIC_TASK_ID === 'plugin-nano-banana'
  && Boolean(process.env.MOSAIC_TASK_DIR) && !process.env.STUDIO_DATA_DIR;

function prepareDataDirectory() {
  if (process.env.STUDIO_DATA_DIR) {
    mkdirSync(process.env.STUDIO_DATA_DIR, { recursive: true });
    return resolve(process.env.STUDIO_DATA_DIR);
  }
  if (process.env.MOSAIC_TASK_DIR) {
    const target = resolve(process.env.MOSAIC_TASK_DIR);
    mkdirSync(target, { recursive: true });
    const source = resolve(root, '.local-data');
    if (!existsSync(resolve(target, 'studio.sqlite'))) {
      for (const name of ['studio.sqlite', 'studio.sqlite-wal', 'studio.sqlite-shm']) {
        const sourceFile = resolve(source, name);
        if (existsSync(sourceFile)) copyFileSync(sourceFile, resolve(target, name));
      }
    }
    return target;
  }
  return resolve(root, '.local-data');
}

function staticDirectory() {
  if (process.env.STUDIO_STATIC_DIR) return resolve(process.env.STUDIO_STATIC_DIR);
  if (process.env.NANO_BANANA_CORE_BUILD === '1') return resolve(root, 'dist/ashura-core-next');
  return resolve(root, 'dist/web-next');
}

async function launch() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('STUDIO_PORT must be an integer between 1 and 65535.');
  }

  process.env.NODE_ENV = 'production';
  if (coreManaged && !process.env.NANO_BANANA_CORE_BUILD
      && existsSync(resolve(root, 'dist/ashura-core-next/index.html'))) {
    process.env.NANO_BANANA_CORE_BUILD = '1';
  }
  const staticDir = staticDirectory();
  if (!existsSync(resolve(staticDir, 'index.html'))) {
    console.warn(`Static files are missing in ${staticDir}. Run the build before starting the server.`);
  }

  const store = openStore(prepareDataDirectory());
  const app = createApp({ store, codex: createCodex(), engine, staticDir, coreManaged });
  const server = app.listen(port, hostname, () => console.log(`http://${hostname}:${port}`));
  server.once('error', error => {
    store.close();
    console.error(error);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(() => store.close());
    });
  }
}

launch().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
