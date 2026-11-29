import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { openStore } from './store.mjs';
import { buildGenerationRequest } from '../prompt-engine/index.mjs';
import { buildPackage, createRefinements, inspectPackage } from './studio-features.mjs';

const copy = 'ЛЁД — 50 ₽\nТОЛЬКО СЕГОДНЯ';

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'studio-features-'));
  const store = openStore(directory);
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'blue' } }).png().toBuffer();
  const version = (id, references) => ({
    id, role: 'assistant', promptEn: 'Cold light. Text: ' + copy, promptRu: 'Холодный свет. Текст: ' + copy,
    assumptionsRu: [], translationStale: false, revision: 0, references,
  });
  const v1 = version('v1', [{ id: 'b', role: 'стиль' }, { id: 'a', role: 'композиция' }]);
  const v2 = version('v2', [{ id: 'c', role: 'свет' }]);
  const chat = {
    id: 'chat', references: ['a', 'b', 'c'].map(id => ({ id, name: id + '.png', mimeType: 'image/png' })),
    messages: [{ id: 'brief', role: 'user', text: 'Афиша с текстом ' + copy }, v1, v2],
  };
  store.save(chat, chat.references.map(({ id }) => ({ id, bytes })));
  return { store, chat, v1, bytes };
}

test('refinement uses selected version, previews without writes and commits one child across service restarts', async t => {
  const { store, chat, v1, bytes } = await fixture(t);
  const options = {
    getChat: store.get,
    readFile: store.file,
    updateChat(id, mutate) {
      const fresh = store.get(id);
      const result = mutate(fresh);
      if (result.changed) store.save(fresh);
      return result;
    },
    generate: async ({ brief, base, images }) => {
      assert.ok(base.id === 'v1' || base.baseMessageId === 'v1');
      assert.deepEqual(images.map(({ name, role }) => [name, role]), [['b.png', 'стиль'], ['a.png', 'композиция']]);
      assert.deepEqual(images[0].bytes, bytes);
      const instruction = buildGenerationRequest({ brief, previousPrompt: base, references: images });
      const payload = JSON.parse(instruction.split('Input JSON:').at(-1));
      assert.ok(payload.previousPrompt.promptEn.endsWith(copy));
      assert.ok(payload.previousPrompt.promptRu.endsWith(copy));
      return {
        promptEn: base.promptEn.replace('Cold', 'Warm'), promptRu: base.promptRu.replace('Холодный', 'Тёплый'),
        assumptionsRu: [],
      };
    },
  };
  const service = createRefinements(options);
  await service.preview(chat.id, v1.id, 'Теплее свет', 0);
  assert.deepEqual(store.get(chat.id), chat);
  const preview = await service.preview(chat.id, v1.id, 'Теплее свет', 0);
  assert.equal(preview.before.promptEn, v1.promptEn);
  assert.ok(preview.promptEn.endsWith(copy) && preview.promptRu.endsWith(copy));
  const { messageId } = service.apply(chat.id, v1.id, preview.previewId);
  assert.equal(createRefinements(options).apply(chat.id, v1.id, preview.previewId).changed, false);
  const saved = store.get(chat.id);
  assert.equal(saved.messages.length, chat.messages.length + 2);
  assert.deepEqual(saved.messages.slice(0, chat.messages.length), chat.messages);
  const child = saved.messages.at(-1);
  assert.equal(child.id, messageId);
  assert.equal(child.baseMessageId, v1.id);
  assert.equal(child.originalBrief, chat.messages[0].text);
  assert.deepEqual(child.references, v1.references);

  const withoutUserMessage = store.get(chat.id);
  withoutUserMessage.messages.splice(-2, 1);
  store.save(withoutUserMessage);
  const nextPreview = await service.preview(chat.id, child.id, 'Ещё теплее', 0);
  service.apply(chat.id, child.id, nextPreview.previewId);
  assert.equal(store.get(chat.id).messages.at(-1).originalBrief, chat.messages[0].text);

  const stale = await service.preview(chat.id, v1.id, 'Теплее свет', 0);
  const concurrent = store.get(chat.id);
  concurrent.messages[1].revision = 1;
  store.save(concurrent);
  assert.throws(() => service.apply(chat.id, v1.id, stale.previewId), { code: 'EDIT_CONFLICT' });
});

test('package verifies the exact version, stale consent, missing files and original ZIP contents', async t => {
  const { store, chat, v1, bytes } = await fixture(t);
  v1.translationStale = true;
  const inspection = inspectPackage(chat, v1, store.file);
  assert.equal(inspection.translationStale, true);
  assert.deepEqual(inspection.references.map(({ number, name, role }) => [number, name, role]),
    [[1, 'b.png', 'стиль'], [2, 'a.png', 'композиция']]);
  assert.throws(() => buildPackage(chat, v1, store.file, inspection), { code: 'STALE_TRANSLATION' });
  assert.throws(() => buildPackage(chat, { ...v1, promptRu: 'Изменено' }, store.file, inspection),
    { code: 'PACKAGE_CHANGED' });
  const missingFile = (chatId, id) => id === 'a' ? undefined : store.file(chatId, id);
  assert.deepEqual(inspectPackage(chat, v1, missingFile).missing, [{ number: 2, name: 'a.png' }]);
  assert.throws(() => buildPackage(chat, v1, missingFile, { ...inspection, allowStale: true }),
    { code: 'REFERENCE_FILE_MISSING', message: /№2 «a\.png»/ });
  const files = unzipSync(buildPackage(chat, v1, store.file, { ...inspection, allowStale: true }));
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  assert.deepEqual(manifest.references, inspection.references);
  assert.deepEqual(Buffer.from(files['references/01-b.png']), bytes);
  assert.deepEqual(Buffer.from(files['references/02-a.png']), bytes);
  assert.equal(strFromU8(files['prompt.en.txt']), v1.promptEn);
  assert.equal(strFromU8(files['prompt.ru.txt']), v1.promptRu);
  v1.translationStale = false;
  assert.doesNotThrow(() => buildPackage(chat, v1, store.file, inspectPackage(chat, v1, store.file)));
});
