import { createStudioFeatureApi } from './features/api'

const json = (method, data) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})

async function request(path, options, binary = false) {
  let response
  try {
    response = await fetch('/api' + path, { cache: 'no-store', ...options })
  } catch {
    throw new Error('Ответ локального сервера не получен. Повторите операцию.')
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw Object.assign(new Error(detail?.error?.message || 'Ошибка сервера (' + response.status + ')'), { code: detail?.error?.code })
  }
  try {
    return await (binary ? response.blob() : response.json())
  } catch {
    throw new Error('Не удалось прочитать ответ локального сервера. Повторите операцию.')
  }
}

const repeatable = (options, key) => ({
  ...options, headers: { ...options.headers, 'Idempotency-Key': key },
})

const chatPath = id => '/chats/' + encodeURIComponent(id)
const messagePath = (id, message) => chatPath(id) + '/messages/' + encodeURIComponent(message)

export const api = {
  branch: (id,message,revision)=>request(messagePath(id,message)+'/branch',json('POST',{revision})),
  ai: (path='',data)=>request('/ai'+path,data?json('POST',data):{}),
  health: () => request('/health'),
  chats: (query = '') => request('/chats?' + new URLSearchParams({ q: query })),
  chat: id => request(chatPath(id)),
  manageChat: (id, patch) => request(chatPath(id), json('PATCH', patch)),
  deleteChat: id => request(chatPath(id), json('DELETE', { confirm: id })),
  settings: () => request('/settings'),
  updateSettings: patch => request('/settings', json('PATCH', patch)),
  resetSettings: () => request('/settings', { method: 'DELETE' }),
  create: key => request('/chats', repeatable(json('POST', {}), key)),
  upload(id, files, key) {
    const body = new FormData()
    for (const file of files) body.append('files', file)
    return request(chatPath(id) + '/references', repeatable({ method: 'POST', body }, key))
  },
  generate: (id, data, key) => request(chatPath(id) + '/generate', repeatable(json('POST', data), key)),
  save: (id, message, data) => request(messagePath(id, message), json('PATCH', data)),
  translate: (id, message, data, key) => request(messagePath(id, message) + '/translate', repeatable(json('POST', data), key)),
  export: (id, message) => request(messagePath(id, message) + '/export', undefined, true),
}

export const studioFeatures = createStudioFeatureApi(request)
