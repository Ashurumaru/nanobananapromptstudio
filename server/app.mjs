import { generations } from './generations.mjs';
import { chatSummary } from '../shared/chat-summary.mjs';
import express from 'express';
import { Writable } from 'node:stream';
import multer from 'multer';
import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { buildPackage, createRefinements, inspectPackage, StudioFeatureError } from './studio-features.mjs';
import { registerPreferences } from './preferences.mjs';

const MAX_FILES = 12;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_BATCH = 40 * 1024 * 1024;
const uploadBytes = Symbol('uploadBytes');
const formats = {
  jpeg: { extension: 'jpg', mimeType: 'image/jpeg' },
  png: { extension: 'png', mimeType: 'image/png' },
  webp: { extension: 'webp', mimeType: 'image/webp' },
};
const upload = multer({
  storage: {
    _handleFile(req, file, done) {
      let size = 0;
      const chunks = [];
      const sink = new Writable({
        write(chunk, encoding, callback) {
          size += chunk.length;
          req[uploadBytes] = (req[uploadBytes] ?? 0) + chunk.length;
          if (req[uploadBytes] <= MAX_BATCH) chunks.push(chunk);
          callback();
        },
      });
      sink.on('finish', () => {
        if (req[uploadBytes] > MAX_BATCH) done(new ApiError(413, 'BATCH_TOO_LARGE', 'Общий размер референсов превышает 40 МиБ.'));
        else done(null, { buffer: Buffer.concat(chunks), size });
      });
      file.stream.once('error', () => sink.destroy());
      file.stream.pipe(sink);
    },
    _removeFile(req, file, done) {
      delete file.buffer;
      done(null);
    },
  },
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

function findAssistant(chat, id) {
  const message = chat.messages.find(message => message.id === id && message.role === 'assistant');
  if (!message) missing('Ответ не найден.');
  return message;
}

function checkRevision(message, revision) {
  if (!Number.isSafeInteger(revision) || revision < 0) invalid('Укажите версию промпта.');
  if (message.revision !== revision) {
    throw new ApiError(409, 'EDIT_CONFLICT', 'Промпт изменился в другой вкладке. Загрузите актуальную версию и сравните её с черновиком.');
  }
}

const hash = value => createHash('sha256').update(value).digest('hex');
const promptField = { en: 'promptEn', ru: 'promptRu' };

function sourceField(lang) {
  if (lang !== 'en' && lang !== 'ru') invalid('Укажите язык исходного текста.');
  return promptField[lang];
}

function previousPromptFor(base, { baseRevision, baseSource }) {
  checkRevision(base, baseRevision);
  if (!baseSource && !base.translationStale) return { promptEn: base.promptEn, promptRu: base.promptRu };
  const field = sourceField(baseSource?.lang ?? base.sourceLang);
  if (baseSource?.text === undefined && base.sourceLang && field !== promptField[base.sourceLang] && base.translationStale) {
    invalid('Выберите актуальный язык исходного промпта.');
  }
  const text = plainText(baseSource?.text ?? base[field], 50_000, field);
  return { promptEn: '', promptRu: '', [field]: text };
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

export function createApp({ store, codex, engine, staticDir, driver, coreManaged = false }) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    // The Windows CORE webview probes readiness before mounting the same-origin editor.
    if (coreManaged && req.method === 'GET' && req.path === '/health'
        && req.socket.remoteAddress === '127.0.0.1' && req.headers.host === '127.0.0.1:4319'
        && req.headers.origin === 'http://tauri.localhost') {
      res.vary('Origin');
      res.set('Access-Control-Allow-Origin', 'http://tauri.localhost');
      return next();
    }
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
  const save = (chat, files, operation) => {
    if (!store.save({ ...chat, updatedAt: now() }, files, operation)) missing('Чат не найден.');
  };
  const operation = (req, scope, payload) => {
    const key = req.get('Idempotency-Key');
    if (key === undefined) return {};
    if (!/^[a-z0-9-]{20,80}$/i.test(key)) invalid('Некорректный ключ повтора операции.');
    const fingerprint = hash(JSON.stringify(payload));
    const prior = store.operation(scope, key);
    if (prior && prior.fingerprint !== fingerprint) {
      throw new ApiError(409, 'REQUEST_CHANGED', 'Ключ повтора уже использован для другого запроса.');
    }
    return { replay: prior && JSON.parse(prior.result), record: result => ({ scope, key, fingerprint, result }) };
  };
  let codexBusy = false;
  let uploadBusy = false;
  const withCodex = async action => {
    if (codexBusy) throw new ApiError(409, 'CODEX_BUSY', 'Codex занят другим запросом. Повторите после его завершения.');
    codexBusy = true;
    try {
      await action();
    } finally {
      codexBusy = false;
    }
  };
  const reply = (res, id) => res.json({ chat: getChat(id) });

  let healthCheck;
  app.get('/api/health', async (req, res) => {
    healthCheck ??= codex.status().finally(() => { healthCheck = undefined; });
    res.json({ ok: true, codex: await healthCheck });
  });
  const refinements = createRefinements({
    getChat,
    readFile: store.file,
    updateChat(id, mutate) {
      const chat = getChat(id);
      const result = mutate(chat);
      if (result.changed) save(chat);
      return result;
    },
    validateReferences(chat, references) {
      const bytes = references.reduce((sum, { id }) => sum + (chat.references.find(ref => ref.id === id)?.bytes ?? 0), 0);
      if (references.length > MAX_FILES || bytes > MAX_BATCH) {
        throw new ApiError(413, 'BATCH_TOO_LARGE', 'Слишком много референсов или их общий размер превышает 40 МиБ.');
      }
    },
    generate({ brief, base, images, references }) {
      const instruction = engine.buildGenerationRequest({
        brief,
        previousPrompt: previousPromptFor(base, {
          baseRevision: base.revision,
          ...(base.translationStale && !base.sourceLang ? { baseSource: { lang: 'en' } } : {}),
        }),
        references: images.map(({ name }, index) => ({ name, role: references[index].role })),
      });
      return runCodex(codex, instruction, engine.generationSchema, images, validGeneration);
    },
  });

  generations(app,{store,getChat,findAssistant,checkRevision,invalid,driver});
  registerPreferences(app, { store, invalid });
  app.get('/api/chats', (req, res) => {
    const query = (typeof req.query.q === 'string' ? req.query.q : '').trim().toLocaleLowerCase('ru');
    const matches = value => value?.toLocaleLowerCase('ru').includes(query);
    const chats = store.all()
      .filter(chat => !query || matches(chat.title) || chat.messages.some(message => message.role === 'user' && matches(message.text)))
      .map(chatSummary)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
    res.json({ chats });
  });
  app.post('/api/chats', (req, res) => {
    const title = req.body?.title === undefined ? 'Новый чат' : plainText(req.body.title, 160, 'название').trim();
    const op = operation(req, 'create', { title });
    if (op.replay) return res.status(201).json({ chat: getChat(op.replay) });
    const chat = { id: randomUUID(), title, createdAt: now(), updatedAt: now(), messages: [], references: [] };
    store.save(chat, [], op.record?.(chat.id));
    res.status(201).json({ chat });
  });
  app.get('/api/chats/:id', (req, res) => reply(res, req.params.id));
  app.patch('/api/chats/:id', (req, res) => {
    const patch = {};
    if (Object.hasOwn(req.body ?? {}, 'title')) patch.title = plainText(req.body.title, 160, 'название').trim();
    for (const field of ['pinned', 'archived']) {
      if (!Object.hasOwn(req.body ?? {}, field)) continue;
      if (typeof req.body[field] !== 'boolean') invalid('Недопустимое состояние чата.');
      patch[field] = req.body[field];
    }
    if (!Object.keys(patch).length) invalid('Укажите изменение чата.');
    if (!store.manage(req.params.id, patch)) missing('Чат не найден.');
    reply(res, req.params.id);
  });
  app.delete('/api/chats/:id', (req, res) => {
    if (req.body?.confirm !== req.params.id) invalid('Подтвердите удаление выбранного чата.');
    if (!store.remove(req.params.id)) missing('Чат не найден.');
    res.json({ id: req.params.id });
  });

  app.post('/api/chats/:id/references', async (req, res) => {
    getChat(req.params.id);
    if (uploadBusy) throw new ApiError(409, 'UPLOAD_BUSY', 'Другая загрузка ещё выполняется. Повторите запрос.');
    uploadBusy = true;
    try {
      await new Promise((resolve, reject) => upload(req, res, error => error ? reject(error) : resolve()));
      if (!req.files?.length) invalid('Добавьте хотя бы один файл.');
      const op = operation(req, `upload:${req.params.id}`, req.files.map(file => [file.originalname, hash(file.buffer)]));
      if (op.replay) return res.status(201).json({ references: op.replay });
      const references = [];
      for (const file of req.files) references.push(await referenceFromUpload(file, req.params.id));
      const chat = getChat(req.params.id);
      chat.references.push(...references);
      save(chat, references.map(({ id }, index) => ({ id, bytes: req.files[index].buffer })), op.record?.(references));
      res.status(201).json({ references });
    } finally {
      uploadBusy = false;
    }
  });

  app.get('/api/chats/:id/references/:refId/file', (req, res) => {
    const file = fileFor(store, getChat(req.params.id), req.params.refId);
    res.type(file.mimeType).send(file.bytes);
  });

  app.post('/api/chats/:id/generate', async (req, res) => {
    const op = operation(req, `generate:${req.params.id}`, req.body ?? null);
    if (op.replay) return reply(res, op.replay);
    await withCodex(async () => {
      const chat = getChat(req.params.id);
      const brief = plainText(req.body?.brief, 30_000, 'описание');
      const references = selectedReferences(chat, req.body.references);
      const base = req.body.baseMessageId == null ? null : findAssistant(chat, req.body.baseMessageId);
      const previousPrompt = base && previousPromptFor(base, req.body);
      const bytes = references.reduce((sum, { id }) => sum + chat.references.find(ref => ref.id === id).bytes, 0);
      if (bytes > MAX_BATCH) throw new ApiError(413, 'BATCH_TOO_LARGE', 'Общий размер референсов превышает 40 МиБ.');
      const images = references.map(({ id }) => fileFor(store, chat, id));
      const { format, detail } = store.settings();
      const instruction = engine.buildGenerationRequest({
        brief, previousPrompt, references: images.map(({ name }, index) => ({ name, role: references[index].role })),
        ...(!base && (format !== 'natural' || detail !== 'balanced') ? { preferences: { format, detail } } : {}),
      });
      const result = await runCodex(codex, instruction, engine.generationSchema, images, validGeneration);
      const latest = getChat(chat.id);
      if (base) checkRevision(findAssistant(latest, base.id), base.revision);
      const { promptEn, promptRu, assumptionsRu } = result;
      latest.messages.push(
        { id: randomUUID(), role: 'user', createdAt: now(), text: brief, references },
        { id: randomUUID(), role: 'assistant', createdAt: now(), promptEn, promptRu, assumptionsRu, references, ...(base ? {baseMessageId:base.id} : {}), translationStale: false, revision: 0 },
      );
      save(latest, [], op.record?.(latest.id));
      reply(res, latest.id);
    });
  });

  app.patch('/api/chats/:id/messages/:messageId', (req, res) => {
    const chat = getChat(req.params.id);
    const message = findAssistant(chat, req.params.messageId);
    checkRevision(message, req.body?.revision);
    const { promptEn, promptRu, sourceLang } = req.body || {};
    if (promptEn === undefined && promptRu === undefined) invalid('Укажите текст для правки.');
    const changed = [];
    for (const [key, value] of Object.entries({ promptEn, promptRu })) {
      if (value === undefined) continue;
      plainText(value, 50_000, key, true);
      if (message[key] !== value) changed.push(key);
      message[key] = value;
    }
    if (changed.length) {
      message.translationStale = true;
      const field = changed.length === 1 ? changed[0] : sourceField(sourceLang);
      message.sourceLang = field === 'promptEn' ? 'en' : 'ru';
      message.revision++;
      save(chat);
    }
    reply(res, chat.id);
  });

  app.post('/api/chats/:id/messages/:messageId/translate', async (req, res) => {
    const op = operation(req, `translate:${req.params.id}:${req.params.messageId}`, req.body ?? null);
    if (op.replay) return reply(res, op.replay);
    await withCodex(async () => {
      const chat = getChat(req.params.id);
      const snapshot = findAssistant(chat, req.params.messageId);
      checkRevision(snapshot, req.body?.revision);
      const sourceLang = req.body.sourceLang;
      sourceField(sourceLang);
      const text = plainText(req.body.text, 50_000, 'исходный текст');
      const instruction = engine.buildTranslationRequest({ sourceLang, text });
      const { translation } = await runCodex(codex, instruction, engine.translationSchema, [], result => validPrompt(result?.translation));
      const latest = getChat(chat.id);
      const message = findAssistant(latest, snapshot.id);
      checkRevision(message, snapshot.revision);
      message.promptEn = sourceLang === 'en' ? text : translation;
      message.promptRu = sourceLang === 'ru' ? text : translation;
      message.translationStale = false;
      delete message.sourceLang;
      message.revision++;
      save(latest, [], op.record?.(latest.id));
      reply(res, latest.id);
    });
  });

  const messageRoute = '/api/chats/:id/messages/:messageId';
  app.post(messageRoute + '/branch', (req,res)=>{
    const chat=getChat(req.params.id);
    const source=findAssistant(chat,req.params.messageId);
    checkRevision(source,req.body.revision);
    const copy={...source,id:randomUUID(),createdAt:now(),baseMessageId:source.id,baseRevision:source.revision,revision:0,branch:true};
    delete copy.baseVersion;
    copy.originalBrief=source.originalBrief??chat.messages[chat.messages.indexOf(source)-1]?.text??'';
    chat.messages.push(copy);
    save(chat);
    res.json({chat,messageId:copy.id});
  });
  app.post(messageRoute + '/refinement/preview', async (req, res) => {
    const { id, messageId } = req.params;
    await withCodex(async () => res.json(await refinements.preview(id, messageId, req.body?.brief, req.body?.baseRevision)));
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
  if (staticDir) {
    const staticRoot = resolve(staticDir);
    app.use(express.static(staticRoot, {
      index: false,
      etag: true,
      setHeaders(res, filePath) {
        const hashed = /[\\/](assets|_next[\\/]static)[\\/]/i.test(filePath);
        res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }));
    // The studio is a single-page app: deep links and the CORE embed URL return index.html.
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.includes('.')) return next();
      res.sendFile(join(staticRoot, 'index.html'), error => { if (error) next(error); });
    });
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
