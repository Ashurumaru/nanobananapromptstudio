import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from './app.mjs';
import { openStore } from './store.mjs';
import { createCodex } from './codex.mjs';
import * as engine from '../prompt-engine/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function launch() {
  const store = openStore(resolve(process.env.STUDIO_DATA_DIR || resolve(root, '.local-data')));
  try {
    const app = createApp({ store, codex: createCodex(), engine, webDirectory: resolve(root, 'web/dist') });
    const server = app.listen(4318, '127.0.0.1', () => console.log('http://127.0.0.1:4318'));
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => {
        if (server.listening) server.close(() => store.close());
      });
    }
    server.on('error', () => {
      console.error('Не удалось запустить локальный сервер на 127.0.0.1:4318.');
      process.exitCode = 1;
      store.close();
    });
  } catch (error) {
    store.close();
    throw error;
  }
}

try {
  launch();
} catch {
  console.error('Не удалось открыть хранилище или запустить локальный сервер.');
  process.exitCode = 1;
}
