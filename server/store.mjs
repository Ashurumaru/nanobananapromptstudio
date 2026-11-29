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
  return {
    close: () => db.close(),
    get: id => {
      const row = read.get(id);
      return row ? JSON.parse(row.data) : null;
    },
    all: () => all.all().map(row => JSON.parse(row.data)),
    file: (chatId, id) => {
      const row = readFile.get(chatId, id);
      return row && Buffer.from(row.data);
    },
    save(chat, files = []) {
      db.exec('BEGIN IMMEDIATE');
      try {
        save.run(chat.id, JSON.stringify(chat));
        for (const { id, bytes } of files) writeFile.run(chat.id, id, bytes);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
