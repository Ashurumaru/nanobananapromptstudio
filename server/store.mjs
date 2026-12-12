import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaults } from './preferences.mjs';

export function openStore(directory) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'studio.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS deleted_chats (id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS operations (
      scope TEXT NOT NULL, key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY (scope, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS files (
      chatId TEXT NOT NULL REFERENCES chats(id), id TEXT NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY (chatId, id)
    ) STRICT;
  `);
  const read = db.prepare('SELECT data FROM chats WHERE id = ?');
  const all = db.prepare('SELECT data FROM chats');
  const save = db.prepare('INSERT INTO chats VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');
  const writeFile = db.prepare('INSERT INTO files VALUES (?, ?, ?)');
  const readFile = db.prepare('SELECT data FROM files WHERE chatId = ? AND id = ?');
  const readOperation = db.prepare('SELECT fingerprint, result FROM operations WHERE scope = ? AND key = ?');
  const writeOperation = db.prepare('INSERT INTO operations VALUES (?, ?, ?, ?)');
  const deleted = db.prepare('SELECT id FROM deleted_chats WHERE id = ?');
  const markDeleted = db.prepare('INSERT INTO deleted_chats VALUES (?)');
  const deleteFiles = db.prepare('DELETE FROM files WHERE chatId = ?');
  const deleteChat = db.prepare('DELETE FROM chats WHERE id = ?');
  const readSettings = db.prepare('SELECT key, value FROM settings');
  const writeSetting = db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const transaction = action => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return {
    directory, db,
    settings: () => ({ ...defaults, ...Object.fromEntries(readSettings.all().map(({ key, value }) => [key, value])) }),
    patchSettings: patch => transaction(() => {
      for (const [key, value] of Object.entries(patch)) writeSetting.run(key, value);
    }),
    manage: (id, patch) => transaction(() => {
      const row = read.get(id);
      if (!row) return false;
      save.run(id, JSON.stringify({ ...JSON.parse(row.data), ...patch }));
      return true;
    }),
    remove: id => transaction(() => {
      if (!read.get(id)) return false;
      markDeleted.run(id);
      deleteFiles.run(id);
      deleteChat.run(id);
      return true;
    }),
    operation: (scope, key) => readOperation.get(scope, key),
    close: () => db.close(),
    get: id => {
      const row = read.get(id);
      if (!row) return null;
      const chat = JSON.parse(row.data);
      for (const message of chat.messages) {
        if (message.role === 'assistant') message.revision ??= 0;
      }
      return chat;
    },
    all: () => all.all().map(row => JSON.parse(row.data)),
    file: (chatId, id) => {
      const row = readFile.get(chatId, id);
      return row && Buffer.from(row.data);
    },
    save(chat, files = [], operation) {
      return transaction(() => {
        if (deleted.get(chat.id)) return false;
        const row = read.get(chat.id);
        if (row) {
          const { title, pinned, archived } = JSON.parse(row.data);
          chat = { ...chat, title, pinned, archived };
        }
        save.run(chat.id, JSON.stringify(chat));
        for (const { id, bytes } of files) writeFile.run(chat.id, id, bytes);
        if (operation) {
          const { scope, key, fingerprint, result } = operation;
          writeOperation.run(scope, key, fingerprint, JSON.stringify(result));
        }
        return true;
      });
    },
  };
}
