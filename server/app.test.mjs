import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import sharp from 'sharp';
import { createApp } from './app.mjs';
import { openStore } from './store.mjs';

test('chat history, checked uploads, frozen export order and atomic translation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'nano-test-'));
  const databasePath = join(directory, 'studio.sqlite');
  const oldStore = new DatabaseSync(databasePath);
  oldStore.exec(`
    CREATE TABLE chats (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
    CREATE TABLE files (
      chatId TEXT NOT NULL REFERENCES chats(id), id TEXT NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY (chatId, id)
    ) STRICT;
  `);
  oldStore.prepare('INSERT INTO chats VALUES (?, ?)').run('legacy', JSON.stringify({
    id: 'legacy', title: 'Старый чат', updatedAt: '2024-01-01T00:00:00.000Z', messages: [{ id: 'legacy-answer', role: 'assistant', promptRu: 'Старый текст' }],
    references: [],
  }));
  oldStore.close();
  const store = openStore(directory);
  assert.deepEqual(store.get('legacy').messages[0], {
    id: 'legacy-answer', role: 'assistant', promptRu: 'Старый текст', revision: 0,
  });
  let shouldFail = false;
  let pauseTranslation;
  let calls = 0;
  let generationInput;
  let translationStarted;
  const engine = {
    buildGenerationRequest: JSON.stringify,
    buildTranslationRequest: JSON.stringify,
    generationSchema: {},
    translationSchema: {},
  };
  const codex = {
    status: async () => ({ ready: true, message: 'OK' }),
    async run(instruction, schema, images) {
      calls++;
      if (shouldFail) throw new Error('sensitive local path');
      if (schema === engine.translationSchema) {
        translationStarted?.();
        if (pauseTranslation) await pauseTranslation;
        return { translation: 'translated «МЯТА 42»' };
      }
      generationInput = JSON.parse(instruction);
      assert.deepEqual(JSON.parse(instruction).references.map(ref => ref.role), ['light', 'style']);
      assert.deepEqual(images.map(image => image.name), ['second.png', 'first.png']);
      return { promptEn: 'English', promptRu: 'Русский', assumptionsRu: [] };
    },
  };
  const server = createApp({ store, codex, engine }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = (path, method = 'GET', data, key) => fetch(base + path, {
    method,
    headers: {
      ...(data !== undefined && !(data instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: data instanceof FormData || data === undefined ? data : JSON.stringify(data),
  });
  const data = async (...args) => {
    const response = await request(...args);
    assert.equal(response.ok, true);
    return response.json();
  };
  assert.equal((await data('/health')).codex.ready, true);
  const createKey = randomUUID();
  const created = await request('/chats', 'POST', {}, createKey);
  assert.equal(created.status, 201);
  await created.body.cancel();
  const { chat } = await data('/chats', 'POST', {}, createKey);
  assert.equal((await data('/chats')).chats.length, 2);
  assert.equal((await request('/chats', 'POST', { title: 'different' }, createKey)).status, 409);
  const { chat: other } = await data('/chats', 'POST', {});
  const path = `/chats/${chat.id}`;
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
  const form = new FormData();
  form.append('files', new Blob([png], { type: 'image/jpeg' }), 'first.jpg');
  form.append('files', new Blob([png]), 'second.png');
  const uploadKey = randomUUID();
  const uploaded = await request(path + '/references', 'POST', form, uploadKey);
  assert.equal(uploaded.status, 201);
  await uploaded.body.cancel();
  const { references: [first, second] } = await data(path + '/references', 'POST', form, uploadKey);
  assert.equal((await data(path)).chat.references.length, 2);
  assert.equal(first.mimeType, 'image/png');
  const invalid = new FormData();
  invalid.append('files', new Blob(['fake'], { type: 'image/png' }), 'fake.png');
  assert.equal((await request(path + '/references', 'POST', invalid)).status, 415);
  const oversized = new FormData();
  const chunk = new Blob([new Uint8Array(9 * 1024 * 1024)], { type: 'image/png' });
  for (let index = 0; index < 5; index++) oversized.append('files', chunk, `oversized-${index}.png`);
  assert.equal((await request(path + '/references', 'POST', oversized)).status, 413);
  assert.equal((await data(path)).chat.references.length, 2);
  assert.equal((await request(`/chats/${other.id}/references/${first.id}/file`)).status, 404);
  assert.deepEqual(Buffer.from(await (await fetch(base.replace('/api', '') + first.url)).arrayBuffer()), png);
  const references = [{ id: second.id, role: 'light' }, { id: first.id, role: 'style' }];
  const payload = { brief: 'Test', references };
  const generateKey = randomUUID();
  const generatedResponse = await request(path + '/generate', 'POST', payload, generateKey);
  assert.equal(generatedResponse.status, 200);
  await generatedResponse.body.cancel();
  const generated = await data(path + '/generate', 'POST', payload, generateKey);
  assert.equal(calls, 1);
  const message = generated.chat.messages[1];
  assert.deepEqual(message.references, references);
  shouldFail = true;
  const failed = await request(path + '/generate', 'POST', payload);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /sensitive/);
  assert.equal((await data(path)).chat.messages.length, 2);
  const messagePath = path + '/messages/' + message.id;
  const legacy = new DatabaseSync(join(directory, 'studio.sqlite'));
  const legacyChat = generated.chat;
  delete legacyChat.messages[1].revision;
  legacy.prepare('UPDATE chats SET data = ? WHERE id = ?').run(JSON.stringify(legacyChat), chat.id);
  legacy.close();
  const tabA = (await data(path)).chat.messages[1];
  const tabB = (await data(path)).chat.messages[1];
  assert.equal(tabA.revision, 0);
  const edited = await data(messagePath, 'PATCH', { promptEn: 'Edited', revision: tabA.revision });
  assert.equal(edited.chat.messages[1].revision, 1);
  assert.equal((await request(messagePath, 'PATCH', { promptEn: 'Lost edit', revision: tabB.revision })).status, 409);
  assert.equal((await request(messagePath + '/translate', 'POST', { sourceLang: 'ru', text: 'Old', revision: tabB.revision })).status, 409);
  assert.equal(edited.chat.messages[1].promptRu, 'Русский');
  assert.equal(edited.chat.messages[1].translationStale, true);
  const translationRequest = { sourceLang: 'ru', text: 'Новый текст «МЯТА 42»', revision: 1 };
  assert.equal((await request(messagePath + '/translate', 'POST', translationRequest)).status, 502);
  assert.equal((await data(path)).chat.messages[1].promptRu, 'Русский');
  shouldFail = false;
  const started = new Promise(resolve => { translationStarted = resolve; });
  let unblock;
  pauseTranslation = new Promise(resolve => { unblock = resolve; });
  const pendingTranslation = request(messagePath + '/translate', 'POST', translationRequest);
  await started;
  const concurrent = await request(path + '/generate', 'POST', payload);
  assert.equal((await concurrent.json()).error.code, 'CODEX_BUSY');
  await data(messagePath, 'PATCH', { promptEn: 'Newer', revision: 1 });
  unblock();
  assert.equal((await pendingTranslation).status, 409);
  pauseTranslation = null;
  const replacement = { ...payload, baseMessageId: message.id, baseRevision: 2 };
  await data(path + '/generate', 'POST', replacement);
  assert.deepEqual(generationInput.previousPrompt, { promptEn: 'Newer', promptRu: '' });
  await data(path + '/generate', 'POST', { ...replacement, baseSource: { lang: 'ru', text: 'Правка «МЯТА 42»' } });
  assert.deepEqual(generationInput.previousPrompt, { promptEn: '', promptRu: 'Правка «МЯТА 42»' });
  translationRequest.revision = 2;
  const translationKey = randomUUID();
  const beforeTranslation = calls;
  const lostTranslation = await request(messagePath + '/translate', 'POST', translationRequest, translationKey);
  assert.equal(lostTranslation.status, 200);
  await lostTranslation.body.cancel();
  const translated = (await data(messagePath + '/translate', 'POST', translationRequest, translationKey)).chat.messages[1];
  assert.equal(calls, beforeTranslation + 1);
  assert.equal(translated.revision, 3);
  assert.equal(translated.promptEn, 'translated «МЯТА 42»');
  assert.equal(translated.promptRu, translationRequest.text);
  assert.equal(translated.translationStale, false);
  const response = await request(messagePath + '/export');
  assert.equal(response.status, 200);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  assert.equal(strFromU8(files['prompt.ru.txt']), translationRequest.text);
  assert.equal(strFromU8(files['prompt.en.txt']), translated.promptEn);
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  assert.deepEqual(manifest.references.map(({ id, role }) => ({ id, role })), references);
  assert.deepEqual(Buffer.from(files[manifest.references[0].path]), png);
  const reopened = openStore(directory);
  try {
    assert.deepEqual(reopened.get(chat.id).messages[1], translated);
    assert.equal(JSON.parse(reopened.operation(`generate:${chat.id}`, generateKey).result), chat.id);
  } finally {
    reopened.close();
  }
});
