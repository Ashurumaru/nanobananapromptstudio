export function chatSummary({ id, title, createdAt, updatedAt, pinned = false, archived = false, messages = [] }) {
  const versionsCount = messages.filter(message => message.role === 'assistant').length;
  const firstUser = messages.find(message => message.role === 'user' && typeof message.text === 'string' && message.text.trim());
  const rawPreview = firstUser ? firstUser.text.replace(/\s+/g, ' ').trim() : '';
  const chars = Array.from(rawPreview);
  const preview = chars.length > 84 ? chars.slice(0, 83).join('').trimEnd() + '…' : rawPreview;
  return { id, title, createdAt, updatedAt, pinned, archived, versionsCount, preview };
}
