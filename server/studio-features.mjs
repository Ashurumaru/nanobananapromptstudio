import { createHash, randomUUID } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';

export class StudioFeatureError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

const fail = (status, code, message) => { throw new StudioFeatureError(status, code, message); };

function versionKey(message) {
  return createHash('sha256').update(JSON.stringify([
    message.id, message.revision, message.promptEn, message.promptRu,
    message.translationStale, message.sourceLang, message.references, message.assumptionsRu,
  ])).digest('hex');
}

function resolveReferences(chat, message, readFile, retainBytes) {
  const missing = [];
  const files = message.references.map(({ id, role }, index) => {
    const reference = chat.references.find(item => item.id === id);
    const bytes = reference && readFile(chat.id, id);
    const number = index + 1;
    const name = reference?.name ?? id;
    if (!bytes?.length) missing.push({ number, name });
    const path = 'references/' + String(number).padStart(2, '0') + '-' + name;
    const entry = { number, id, role, path, name, mimeType: reference?.mimeType };
    return retainBytes ? { entry, bytes } : { entry };
  });
  return { files, missing };
}

function assertFiles(missing) {
  if (missing.length) fail(409, 'REFERENCE_FILE_MISSING', 'Нет исходника: ' +
    missing.map(({ number, name }) => '№' + number + ' «' + name + '»').join(', ') + '.');
}

export function inspectPackage(chat, message, readFile) {
  const { files, missing } = resolveReferences(chat, message, readFile, false);
  return {
    version: versionKey(message),
    translationStale: Boolean(message.translationStale),
    sourceLang: message.sourceLang,
    references: files.map(({ entry }) => entry),
    missing,
  };
}

export function buildPackage(chat, message, readFile, approval) {
  if (approval && approval.version !== versionKey(message)) {
    fail(409, 'PACKAGE_CHANGED', 'Версия изменилась. Проверьте пакет ещё раз.');
  }
  const { files, missing } = resolveReferences(chat, message, readFile, true);
  assertFiles(missing);
  if (approval && message.translationStale && !approval.allowStale) {
    fail(409, 'STALE_TRANSLATION', 'Перевод устарел. Обновите его или подтвердите скачивание.');
  }
  const entries = {
    'prompt.en.txt': strToU8(message.promptEn),
    'prompt.ru.txt': strToU8(message.promptRu),
    'manifest.json': strToU8(JSON.stringify({ references: files.map(({ entry }) => entry) }, null, 2)),
  };
  for (const { entry, bytes } of files) entries[entry.path] = bytes;
  return Buffer.from(zipSync(entries, { level: 0 }));
}

export function createRefinements({ getChat, updateChat, readFile, generate, validateReferences = () => {}, clock = Date.now }) {
  const previews = new Map();
  const ttl = 20 * 60 * 1000;
  const findBase = (chat, id) => {
    const message = chat.messages.find(item => item.role === 'assistant' && item.id === id);
    if (!message) fail(404, 'NOT_FOUND', 'Исходная версия не найдена.');
    return message;
  };

  return {
    async preview(chatId, baseId, value, baseRevision) {
      if (typeof value !== 'string' || !value.trim() || value.length > 2000) {
        fail(400, 'INVALID_INPUT', 'Введите уточнение длиной до 2000 знаков.');
      }
      const brief = value.trim();
      const chat = getChat(chatId);
      const base = findBase(chat, baseId);
      if (base.revision !== baseRevision) {
        fail(409, 'EDIT_CONFLICT', 'Исходная версия изменилась. Обновите чат.');
      }
      const baseVersion = versionKey(base);
      const baseIndex = chat.messages.findIndex(item => item.id === baseId);
      const request = chat.messages[baseIndex - 1];
      const baseBrief = base.originalBrief ?? (request?.role === 'user' ? request.text : '') ?? '';
      validateReferences(chat, base.references);
      const { files, missing } = resolveReferences(chat, base, readFile, true);
      assertFiles(missing);
      const references = base.references.map(item => ({ ...item }));
      const images = files.map(({ entry, bytes }) => ({ ...entry, bytes, extension: entry.name.split('.').at(-1) }));
      const result = await generate({ brief, baseBrief, base, images, references });
      if (versionKey(findBase(getChat(chatId), baseId)) !== baseVersion) {
        fail(409, 'EDIT_CONFLICT', 'Исходная версия изменилась. Запустите уточнение заново.');
      }
      const previewId = randomUUID();
      const expires = clock() + ttl;
      for (const [id, preview] of previews) if (preview.expires <= clock()) previews.delete(id);
      if (previews.size >= 32) previews.delete(previews.keys().next().value);
      previews.set(previewId, { expires, chatId, baseId, baseVersion, baseBrief, brief, references, result });
      return { previewId, before: { promptEn: base.promptEn, promptRu: base.promptRu },
        promptEn: result.promptEn, promptRu: result.promptRu };
    },

    apply(chatId, baseId, previewId) {
      if (typeof previewId !== 'string') fail(400, 'INVALID_INPUT', 'Выберите предпросмотр.');
      const reply = updateChat(chatId, chat => {
        const existing = chat.messages.find(item => item.role === 'assistant' &&
          item.id === previewId && item.baseMessageId === baseId && item.baseVersion);
        if (existing) return { messageId: existing.id, changed: false };
        const preview = previews.get(previewId);
        if (!preview || preview.chatId !== chatId || preview.baseId !== baseId || preview.expires <= clock()) {
          fail(410, 'PREVIEW_EXPIRED', 'Предпросмотр недоступен. Запустите уточнение заново.');
        }
        const base = findBase(chat, baseId);
        if (versionKey(base) !== preview.baseVersion) {
          fail(409, 'EDIT_CONFLICT', 'Исходная версия изменилась. Запустите уточнение заново.');
        }
        const createdAt = new Date(clock()).toISOString();
        const { promptEn, promptRu, assumptionsRu } = preview.result;
        chat.messages.push(
          { id: randomUUID(), role: 'user', createdAt, text: preview.brief, references: preview.references },
          { id: previewId, role: 'assistant', createdAt, promptEn, promptRu, assumptionsRu,
            references: preview.references, translationStale: false, revision: 0, baseMessageId: baseId,
            baseVersion: preview.baseVersion, originalBrief: preview.baseBrief },
        );
        return { messageId: previewId, changed: true };
      });
      previews.delete(previewId);
      return reply;
    },
  };
}
