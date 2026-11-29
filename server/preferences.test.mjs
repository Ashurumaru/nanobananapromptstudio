import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.mjs';
import { createApp } from './app.mjs';
import * as engine from '../prompt-engine/index.mjs';

test('chat management and settings persist across an isolated SQLite restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'studio-preferences-'));
  const old = new DatabaseSync(join(directory, 'studio.sqlite'));
  old.exec('CREATE TABLE chats (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT');
  old.prepare('INSERT INTO chats VALUES (?, ?)').run('legacy', JSON.stringify({
    id: 'legacy', title: 'Старый чат', updatedAt: '2024-01-01T00:00:00.000Z', references: [],
    messages: [{ role: 'user', text: 'Янтарный свет' }, { id: 'version', role: 'assistant', promptEn: 'Original' }],
  }));
  old.close();
  let store, server, base, instruction, unblock, started;
  async function start() {
    store = openStore(directory);
    server = createApp({ store, engine, codex: {
      status: async () => ({ ready: true }),
      run: async value => {
        instruction = value;
        if (started) {
          const wait = new Promise(resolve => { unblock = resolve; });
          started();
          await wait;
        }
        return { promptEn: 'New answer', promptRu: 'Новый ответ', assumptionsRu: [] };
      },
    } }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  }
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  async function request(path, method = 'GET', payload, status = 200) {
    const res = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    return data;
  }
  try {
    await start();
    const { chats: [legacy] } = await request('/chats?q=' + encodeURIComponent('ЯНТАРНЫЙ'));
    assert.equal(legacy.id, 'legacy');
    assert.equal(legacy.pinned, false);
    assert.equal(legacy.archived, false);
    const original = (await request('/chats/legacy')).chat.messages[1];
    const { chat: { id } } = await request('/chats', 'POST', { title: 'Другой чат' }, 201);
    await request('/chats/legacy', 'PATCH', { title: 'Переименованный', pinned: true });
    await request('/chats/legacy', 'PATCH', { archived: true });
    await request('/settings', 'PATCH', { theme: 'dark', art: 'off', language: 'ru', format: 'sections', detail: 'detailed' });
    await stop();
    await start();
    const { chats } = await request('/chats');
    assert.equal(chats[0].title, 'Переименованный');
    assert.equal(chats[0].pinned, true);
    assert.equal(chats[0].archived, true);
    assert.deepEqual((await request('/settings')).settings, {
      theme: 'dark', art: 'off', language: 'ru', format: 'sections', detail: 'detailed',
    });
    await request('/chats/legacy', 'PATCH', { archived: false });
    const pending = new Promise(resolve => { started = resolve; });
    const generation = request('/chats/legacy/generate', 'POST', { brief: 'Use one short paragraph.', references: [] });
    await pending;
    try {
      await request('/chats/legacy', 'PATCH', { title: 'Во время сборки' });
    } finally {
      unblock();
      started = null;
    }
    const result = (await generation).chat;
    assert.equal(result.title, 'Во время сборки');
    assert.equal(result.archived, false);
    assert.match(instruction, /Honor explicit requirements in the brief/);
    assert.match(instruction, /Prefer short labeled sections/);
    assert.match(instruction, /Describe relevant visual choices in depth/);
    assert.equal(result.messages[2].text, 'Use one short paragraph.');
    assert.deepEqual(result.messages[1], original);
    await request('/chats/legacy', 'DELETE', { confirm: id }, 400);
    await request('/chats/legacy');
    const stale = store.get('legacy');
    await request('/chats/legacy', 'DELETE', { confirm: 'legacy' });
    assert.equal(store.save(stale), false);
    await request('/chats/legacy', 'GET', undefined, 404);
    await request('/chats/' + id);
    const reset = (await request('/settings', 'DELETE')).settings;
    assert.equal(reset.theme, 'reference');
    assert.equal(reset.art, 'on');
    assert.equal((await request('/chats')).chats.length, 1);
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
