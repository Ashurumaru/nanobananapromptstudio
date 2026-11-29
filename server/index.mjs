import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import next from 'next';
import { createApp } from './app.mjs';
import { openStore } from './store.mjs';
import { createCodex } from './codex.mjs';
import * as engine from '../prompt-engine/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const hostname = '127.0.0.1';
const port = Number(process.env.STUDIO_PORT ?? 4318);

async function launch() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('STUDIO_PORT must be an integer between 1 and 65535.');
  }

  process.env.NODE_ENV = 'production';
  const frontend = next({ dev: false, dir: root, hostname, port });
  await frontend.prepare();

  const store = openStore(resolve(process.env.STUDIO_DATA_DIR || resolve(root, '.local-data')));
  const app = createApp({ store, codex: createCodex(), engine, render: frontend.getRequestHandler() });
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
