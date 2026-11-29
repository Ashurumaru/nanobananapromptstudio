export function createStudioFeatureApi(request) {
  const path = (chatId, messageId) =>
    '/chats/' + encodeURIComponent(chatId) + '/messages/' + encodeURIComponent(messageId)

  const post = body => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  return {
    preview: (chatId, messageId, brief, baseRevision) =>
      request(path(chatId, messageId) + '/refinement/preview', post({ brief, baseRevision })),
    apply: (chatId, messageId, previewId) =>
      request(path(chatId, messageId) + '/refinement/apply', post({ previewId })),
    inspect: (chatId, messageId) => request(path(chatId, messageId) + '/package'),
    download: (chatId, messageId, version, allowStale = false) =>
      request(path(chatId, messageId) + '/package', post({ version, allowStale }), true),
  }
}
