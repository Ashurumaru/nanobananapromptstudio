import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import sharp from 'sharp';
import { createApp } from './app.mjs';
import { openStore } from './store.mjs';

test('chat history, checked uploads, frozen export order and atomic translation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'nano-test-'));
  const store = openStore(directory);
  let shouldFail = false;
  const engine = {
    buildGenerationRequest: JSON.stringify,
    buildTranslationRequest: JSON.stringify,
    generationSchema: {},
    translationSchema: {},
  };
  const codex = {
    status: async () => ({ ready: true, message: 'OK' }),
    async run(instruction, schema, images) {
      if (shouldFail) throw new Error('sensitive local path');
      if (schema === engine.translationSchema) return { translation: 'translated' };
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
  const request = (path, method = 'GET', data) => fetch(base + path, {
    method,
    ...(data instanceof FormData
      ? { body: data }
      : data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
  const data = async (...args) => {
    const response = await request(...args);
    assert.equal(response.ok, true);
    return response.json();
  };
  assert.equal((await data('/health')).codex.ready, true);
  const { chat } = await data('/chats', 'POST', {});
  const { chat: other } = await data('/chats', 'POST', {});
  const path = `/chats/${chat.id}`;
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
  const form = new FormData();
  form.append('files', new Blob([png], { type: 'image/jpeg' }), 'first.jpg');
  form.append('files', new Blob([png]), 'second.png');
  const { references: [first, second] } = await data(path + '/references', 'POST', form);
  assert.equal(first.mimeType, 'image/png');
  const invalid = new FormData();
  invalid.append('files', new Blob(['fake'], { type: 'image/png' }), 'fake.png');
  assert.equal((await request(path + '/references', 'POST', invalid)).status, 415);
  assert.equal((await request(`/chats/${other.id}/references/${first.id}/file`)).status, 404);
  assert.deepEqual(Buffer.from(await (await fetch(base.replace('/api', '') + first.url)).arrayBuffer()), png);
  const references = [{ id: second.id, role: 'light' }, { id: first.id, role: 'style' }];
  const payload = { brief: 'Test', references };
  const generated = await data(path + '/generate', 'POST', payload);
  const message = generated.chat.messages[1];
  assert.deepEqual(message.references, references);
  shouldFail = true;
  const failed = await request(path + '/generate', 'POST', payload);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /sensitive/);
  assert.equal((await data(path)).chat.messages.length, 2);
  const messagePath = path + '/messages/' + message.id;
  const edited = await data(messagePath, 'PATCH', { promptEn: 'Edited' });
  assert.equal(edited.chat.messages[1].promptRu, 'Русский');
  assert.equal(edited.chat.messages[1].translationStale, true);
  const translationRequest = { sourceLang: 'ru', text: 'Новый текст' };
  assert.equal((await request(messagePath + '/translate', 'POST', translationRequest)).status, 502);
  assert.equal((await data(path)).chat.messages[1].promptRu, 'Русский');
  shouldFail = false;
  const translated = (await data(messagePath + '/translate', 'POST', translationRequest)).chat.messages[1];
  assert.equal(translated.promptEn, 'translated');
  assert.equal(translated.promptRu, 'Новый текст');
  assert.equal(translated.translationStale, false);
  const response = await request(messagePath + '/export');
  assert.equal(response.status, 200);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  assert.equal(strFromU8(files['prompt.ru.txt']), 'Новый текст');
  assert.equal(strFromU8(files['prompt.en.txt']), 'translated');
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  assert.deepEqual(manifest.references.map(({ id, role }) => ({ id, role })), references);
  assert.deepEqual(Buffer.from(files[manifest.references[0].path]), png);
  const reopened = openStore(directory);
  try {
    assert.deepEqual(reopened.get(chat.id).messages[1], translated);
  } finally {
    reopened.close();
  }
});
