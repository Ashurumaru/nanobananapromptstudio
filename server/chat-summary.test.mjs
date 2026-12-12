import test from 'node:test';
import assert from 'node:assert/strict';
import { chatSummary } from '../shared/chat-summary.mjs';

test('opening a full chat preserves sidebar metadata and counts only generated versions', () => {
  const chat = {
    id: 'entry', title: 'Study', pinned: true, archived: false,
    createdAt: '2026-01-01', updatedAt: '2026-01-02',
    messages: [
      { role: 'user', text: '   ' },
      { role: 'user', text: '  morning\n    light  ' },
      { role: 'assistant', promptEn: 'first version' },
      { role: 'user', text: 'change lighting' },
      { role: 'assistant', promptEn: 'second version' },
    ],
    references: [{ id: 'image' }],
  };
  assert.deepEqual(chatSummary(chat), {
    id: chat.id, title: chat.title, pinned: true, archived: false,
    createdAt: chat.createdAt, updatedAt: chat.updatedAt,
    preview: 'morning light', versionsCount: 2,
  });
  assert.equal(chatSummary({ ...chat, messages: [] }).versionsCount, 0);
  assert.equal(chatSummary({ ...chat, messages: [] }).preview, '');
});
