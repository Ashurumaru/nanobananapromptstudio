import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { buildPackage, createRefinements, inspectPackage, StudioFeatureError } from './studio-features.mjs';
import { join } from 'node:path';

const MAX_FILES = 12;
const MAX_FILE = 10 * 1024 * 1024;
const formats = {
  jpeg: { extension: 'jpg', mimeType: 'image/jpeg' },
  png: { extension: 'png', mimeType: 'image/png' },
  webp: { extension: 'webp', mimeType: 'image/webp' },
};
const upload = multer({
  limits: { files: MAX_FILES, fileSize: MAX_FILE, fields: 0, parts: MAX_FILES + 1 },
}).array('files', MAX_FILES);

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

function invalid(message) {
  throw new ApiError(400, 'INVALID_INPUT', message);
}

function missing(message) {
  throw new ApiError(404, 'NOT_FOUND', message);
}

function plainText(value, limit, label, allowEmpty = false) {
  if (typeof value !== 'string' || value.length > limit || (!allowEmpty && !value.trim())) {
    invalid(`Проверьте поле «${label}».`);
  }
  return value;
}

function now() {
  return new Date().toISOString();
}

function summary({ id, title, createdAt, updatedAt }) {
  return { id, title, createdAt, updatedAt };
}

function findAssistant(chat, id) {
  const message = chat.messages.find(message => message.id === id && message.role === 'assistant');
  if (!message) missing('Ответ не найден.');
  return message;
}

function selectedReferences(chat, selection) {
  if (!Array.isArray(selection) || selection.length > MAX_FILES) invalid('Неверный список референсов.');
  const seen = new Set();
  return selection.map(item => {
    const reference = chat.references.find(reference => reference.id === item?.id);
    if (!reference || seen.has(reference.id)) invalid('Референс не найден в чате или выбран повторно.');
    seen.add(reference.id);
    return { id: reference.id, role: plainText(item.role, 60, 'роль референса', true) };
  });
}

function originalName(name, extension) {
  const leaf = name.split(/[\\/]/).at(-1);
  const stem = leaf.replace(/\.[^.]*$/, '').replace(/[\p{C}<>:"|?*]/gu, '_').trim().slice(0, 100);
  return `${stem || 'reference'}.${extension}`;
}

async function referenceFromUpload(file, chatId) {
  const image = sharp(file.buffer, { failOn: 'warning', limitInputPixels: 25_000_000 });
  try {
    const metadata = await image.metadata();
    const format = Object.hasOwn(formats, metadata.format) && formats[metadata.format];
    if (!format || metadata.pages > 1) throw new Error();
    await image.stats();
    const id = randomUUID();
    // Multipart filenames from browsers are UTF-8, which Multer reads as Latin-1.
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const name = originalName(decoded.includes('\uFFFD') ? file.originalname : decoded, format.extension);
    return { id, name, mimeType: format.mimeType, bytes: file.size, url: `/api/chats/${chatId}/references/${id}/file` };
  } catch {
    throw new ApiError(415, 'INVALID_IMAGE', 'Выберите корректное изображение PNG, JPEG или WebP до 25 Мп.');
  }
}

function fileFor(store, chat, id) {
  const reference = chat.references.find(reference => reference.id === id);
  if (!reference) missing('Референс не найден.');
  const bytes = store.file(chat.id, id);
  if (!bytes) missing('Файл референса не найден.');
  return { ...reference, bytes, extension: reference.name.split('.').at(-1) };
}

async function runCodex(codex, instruction, schema, images, validate) {
  try {
    const result = await codex.run(instruction, schema, images);
    if (!validate(result)) throw new Error('CLI_RESULT');
    return result;
  } catch (error) {
    if (error.message === 'CLI_TIMEOUT') throw new ApiError(504, 'CODEX_TIMEOUT', 'Codex не ответил вовремя.');
    throw new ApiError(502, 'CODEX_FAILED', 'Codex не вернул результат. Проверьте вход и повторите запрос.');
  }
}

const validPrompt = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 50_000;
const validGeneration = result => result && validPrompt(result.promptEn) && validPrompt(result.promptRu)
  && Array.isArray(result.assumptionsRu) && result.assumptionsRu.every(value => typeof value === 'string');

export function createApp({ store, codex, engine, webDirectory }) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const localHost = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;
    let validOrigin = !req.headers.origin;
    if (req.headers.origin) {
      try {
        const origin = new URL(req.headers.origin);
        validOrigin = origin.protocol === 'http:' && localHost.test(origin.host);
      } catch {
        // An invalid origin is rejected below.
      }
    }
    if (!localHost.test(req.headers.host || '') || !validOrigin || req.headers['sec-fetch-site'] === 'cross-site') {
      throw new ApiError(403, 'FORBIDDEN', 'Запрос доступен только на локальном компьютере.');
    }
    next();
  });
  app.use('/api', express.json({ limit: '512kb' }));

  const getChat = id => {
    const chat = store.get(id);
    if (!chat) missing('Чат не найден.');
    return chat;
  };
  const save = (chat, files) => store.save({ ...chat, updatedAt: now() }, files);
  const reply = (res, id) => res.json({ chat: getChat(id) });

  const refinements = createRefinements({
    getChat,
    readFile: store.file,
    updateChat(id, mutate) {
      const chat = getChat(id);
      const result = mutate(chat);
      if (result.changed) save(chat);
      return result;
    },
    generate({ brief, base, images, references }) {
      const instruction = engine.buildGenerationRequest({
        brief,
        previousPrompt: base.translationStale && base.sourceLang === 'ru'
          ? { promptEn: '', promptRu: base.promptRu }
          : { promptEn: base.promptEn, promptRu: base.translationStale ? '' : base.promptRu },
        references: images.map(({ name }, index) => ({ name, role: references[index].role })),
      });
      return runCodex(codex, instruction, engine.generationSchema, images, validGeneration);
    },
  });

  app.get('/api/health', async (req, res) => res.json({ ok: true, codex: await codex.status() }));
  app.get('/api/chats', (req, res) => {
    res.json({ chats: store.all().map(summary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
  });
  app.post('/api/chats', (req, res) => {
    const title = req.body?.title === undefined ? 'Новый чат' : plainText(req.body.title, 160, 'название').trim();
    const chat = { id: randomUUID(), title, createdAt: now(), updatedAt: now(), messages: [], references: [] };
    store.save(chat);
    res.status(201).json({ chat });
  });
  app.get('/api/chats/:id', (req, res) => reply(res, req.params.id));
  app.patch('/api/chats/:id', (req, res) => {
    const chat = getChat(req.params.id);
    chat.title = plainText(req.body?.title, 160, 'название').trim();
    save(chat);
    reply(res, chat.id);
  });

  app.post('/api/chats/:id/references', (req, res, next) => {
    getChat(req.params.id);
    upload(req, res, next);
  }, async (req, res) => {
    if (!req.files?.length) invalid('Добавьте хотя бы один файл.');
    const references = [];
    for (const file of req.files) references.push(await referenceFromUpload(file, req.params.id));
    const chat = getChat(req.params.id);
    chat.references.push(...references);
    save(chat, references.map(({ id }, index) => ({ id, bytes: req.files[index].buffer })));
    res.status(201).json({ references });
  });

  app.get('/api/chats/:id/references/:refId/file', (req, res) => {
    const file = fileFor(store, getChat(req.params.id), req.params.refId);
    res.type(file.mimeType).send(file.bytes);
  });

  app.post('/api/chats/:id/generate', async (req, res) => {
    const chat = getChat(req.params.id);
    const brief = plainText(req.body?.brief, 30_000, 'описание');
    const references = selectedReferences(chat, req.body.references);
    const base = req.body.baseMessageId == null ? null : findAssistant(chat, req.body.baseMessageId);
    const previousPrompt = base && { promptEn: base.promptEn, promptRu: base.promptRu };
    const images = references.map(({ id }) => fileFor(store, chat, id));
    const instruction = engine.buildGenerationRequest({
      brief, previousPrompt, references: images.map(({ name }, index) => ({ name, role: references[index].role })),
    });
    const result = await runCodex(codex, instruction, engine.generationSchema, images, validGeneration);
    const latest = getChat(chat.id);
    const { promptEn, promptRu, assumptionsRu } = result;
    latest.messages.push(
      { id: randomUUID(), role: 'user', createdAt: now(), text: brief, references },
      { id: randomUUID(), role: 'assistant', createdAt: now(), promptEn, promptRu, assumptionsRu, references, translationStale: false },
    );
    save(latest);
    reply(res, latest.id);
  });

  app.patch('/api/chats/:id/messages/:messageId', (req, res) => {
    const chat = getChat(req.params.id);
    const message = findAssistant(chat, req.params.messageId);
    const { promptEn, promptRu } = req.body || {};
    if (promptEn === undefined && promptRu === undefined) invalid('Укажите текст для правки.');
    for (const [key, value] of Object.entries({ promptEn, promptRu })) {
      if (value === undefined) continue;
      plainText(value, 50_000, key, true);
      if (message[key] !== value) message.translationStale = true;
      message[key] = value;
    }
    save(chat);
    reply(res, chat.id);
  });

  app.post('/api/chats/:id/messages/:messageId/translate', async (req, res) => {
    const chat = getChat(req.params.id);
    const snapshot = findAssistant(chat, req.params.messageId);
    const sourceLang = req.body?.sourceLang;
    if (sourceLang !== 'en' && sourceLang !== 'ru') invalid('Укажите язык исходного текста.');
    const text = plainText(req.body.text, 50_000, 'исходный текст');
    const instruction = engine.buildTranslationRequest({ sourceLang, text });
    const { translation } = await runCodex(codex, instruction, engine.translationSchema, [], result => validPrompt(result?.translation));
    const latest = getChat(chat.id);
    const message = findAssistant(latest, snapshot.id);
    if (message.promptEn !== snapshot.promptEn || message.promptRu !== snapshot.promptRu) {
      throw new ApiError(409, 'EDIT_CONFLICT', 'Текст изменился во время перевода. Повторите перевод.');
    }
    message.promptEn = sourceLang === 'en' ? text : translation;
    message.promptRu = sourceLang === 'ru' ? text : translation;
    message.translationStale = false;
    save(latest);
    reply(res, latest.id);
  });

  const messageRoute = '/api/chats/:id/messages/:messageId';
  app.post(messageRoute + '/refinement/preview', async (req, res) => {
    const { id, messageId } = req.params;
    res.json(await refinements.preview(id, messageId, req.body?.brief, req.body?.baseRevision));
  });
  app.post(messageRoute + '/refinement/apply', (req, res) => {
    const { id, messageId } = req.params;
    const applied = refinements.apply(id, messageId, req.body?.previewId);
    res.json({ chat: getChat(id), messageId: applied.messageId });
  });

  app.get(messageRoute + '/package', (req, res) => {
    const chat = getChat(req.params.id);
    res.json(inspectPackage(chat, findAssistant(chat, req.params.messageId), store.file));
  });
  app.post(messageRoute + '/package', (req, res) => {
    const { version, allowStale } = req.body ?? {};
    if (typeof version !== 'string' || typeof allowStale !== 'boolean') invalid('Сначала проверьте пакет.');
    const chat = getChat(req.params.id);
    const message = findAssistant(chat, req.params.messageId);
    const zip = buildPackage(chat, message, store.file, { version, allowStale });
    res.attachment(`prompt-${message.id}.zip`).send(zip);
  });
  app.get(messageRoute + '/export', (req, res) => {
    const chat = getChat(req.params.id);
    const message = findAssistant(chat, req.params.messageId);
    const zip = buildPackage(chat, message, store.file);
    res.attachment(`prompt-${message.id}.zip`).send(zip);
  });

  app.use('/api', () => missing('Маршрут не найден.'));
  if (webDirectory) {
    app.use(express.static(webDirectory));
    app.get('/{*path}', (req, res) => res.sendFile(join(webDirectory, 'index.html')));
  }
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ApiError || error instanceof StudioFeatureError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error.code === 'LIMIT_FILE_SIZE' || error.status === 413) {
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Файл или запрос слишком большой. Максимум для файла — 10 МиБ.' } });
    }
    if (error instanceof multer.MulterError || (req.is('multipart/form-data') && !error.status) || error.status === 400) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Проверьте формат запроса и число файлов.' } });
    }
    if (error.status === 404) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Страница не найдена.' } });
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Не удалось обработать запрос.' } });
  });
  return app;
}
