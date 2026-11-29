import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openStore(directory) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'studio.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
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
  return {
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
      db.exec('BEGIN IMMEDIATE');
      try {
        save.run(chat.id, JSON.stringify(chat));
        for (const { id, bytes } of files) writeFile.run(chat.id, id, bytes);
        if (operation) {
          const { scope, key, fingerprint, result } = operation;
          writeOperation.run(scope, key, fingerprint, JSON.stringify(result));
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
