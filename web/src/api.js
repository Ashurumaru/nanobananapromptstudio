import { createStudioFeatureApi } from './features/api'

const json = (method, data) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})

async function request(path, options, binary = false) {
  const response = await fetch('/api' + path, { cache: 'no-store', ...options })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.error?.message || 'Ошибка сервера (' + response.status + ')')
  }
  return binary ? response.blob() : response.json()
}

const chatPath = id => '/chats/' + encodeURIComponent(id)
const messagePath = (id, message) => chatPath(id) + '/messages/' + encodeURIComponent(message)

export const api = {
  health: () => request('/health'),
  chats: () => request('/chats'),
  chat: id => request(chatPath(id)),
  create: () => request('/chats', json('POST', {})),
  upload(id, files) {
    const body = new FormData()
    for (const file of files) body.append('files', file)
    return request(chatPath(id) + '/references', { method: 'POST', body })
  },
  generate: (id, data) => request(chatPath(id) + '/generate', json('POST', data)),
  save: (id, message, data) => request(messagePath(id, message), json('PATCH', data)),
  translate: (id, message, data) => request(messagePath(id, message) + '/translate', json('POST', data)),
  export: (id, message) => request(messagePath(id, message) + '/export', undefined, true),
}

export const studioFeatures = createStudioFeatureApi(request)
