import React, { useEffect, useId, useRef, useState } from 'react'
import { api } from './api'

const roles = ['персонаж', 'композиция', 'свет', 'стиль', 'фон']
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' })
const promptKey = { en: 'promptEn', ru: 'promptRu' }
const maxFiles = 12
const maxFileBytes = 10 * 1024 * 1024
const maxBatchBytes = 40 * 1024 * 1024
const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
const draftKey = (chatId, messageId) => JSON.stringify([chatId, messageId ?? null])

function validateReferences(items) {
  if (items.length > maxFiles) return 'Выберите не более 12 референсов.'
  if (items.some(item => (item.file?.size ?? item.bytes) > maxFileBytes)) return 'Один файл может занимать не более 10 МиБ.'
  if (items.reduce((sum, item) => sum + (item.file?.size ?? item.bytes), 0) > maxBatchBytes) {
    return 'Общий размер референсов не должен превышать 40 МиБ.'
  }
  return ''
}

async function validateImageDimensions(items) {
  for (const { file, url, name } of items) {
    if (!file) continue
    const image = new Image()
    image.src = url
    try {
      await image.decode()
    } catch {
      throw new Error('Не удалось прочитать изображение «' + name + '».')
    }
    if (image.naturalWidth * image.naturalHeight > 25_000_000) {
      throw new Error('Изображение «' + name + '» превышает 25 Мп.')
    }
  }
}

function References({ items, change, disabled, reportError }) {
  const input = useRef(null)
  const roleList = useId()
  const [dragging, setDragging] = useState(false)

  function add(files) {
    const images = Array.from(files)
    if (!images.length) return
    if (images.some(file => file.type ? !imageTypes.includes(file.type) : !/\.(png|jpe?g|webp)$/i.test(file.name))) {
      reportError('Выберите изображения PNG, JPEG или WebP.')
      return
    }
    const failure = validateReferences([...items, ...images.map(file => ({ file }))])
    if (failure) {
      reportError(failure)
      return
    }
    reportError('')
    change([...items, ...images.map(file => ({
      id: crypto.randomUUID(), name: file.name, file, role: '', url: URL.createObjectURL(file),
    }))])
  }

  function move(index, offset) {
    const reordered = [...items]
    const [item] = reordered.splice(index, 1)
    reordered.splice(index + offset, 0, item)
    change(reordered)
  }

  return <>
    <div className={'drop' + (dragging ? ' dragging' : '')}
      onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        if (!disabled) add(event.dataTransfer.files)
      }}>
      <span className="drop-icon" aria-hidden="true">↥</span>
      <div><button className="text-button" type="button" onClick={() => input.current.click()} disabled={disabled}>Выбрать изображения</button>
        <p>или перетащите их сюда</p></div>
      <input ref={input} type="file" multiple accept={imageTypes.join(',')} hidden onChange={event => {
        add(event.target.files)
        event.target.value = ''
      }} />
    </div>
    <datalist id={roleList}>{roles.map(role => <option key={role} value={role} />)}</datalist>
    {items.length > 0 && <ol className="references">{items.map((item, index) =>
      <li className="reference" key={item.id}>
        <div className="preview"><img src={item.url} alt={item.name} /><span>{index + 1}</span></div>
        <div className="reference-body">
          <span className="file-name" title={item.name}>{item.name}</span>
          <input list={roleList} maxLength={60} placeholder="Роль" aria-label={'Роль референса ' + (index + 1)} value={item.role}
            disabled={disabled} onChange={event => change(items.map(entry =>
              entry.id === item.id ? { ...entry, role: event.target.value } : entry))} />
          <div className="reference-actions">
            <button type="button" aria-label={'Поднять референс ' + (index + 1)} disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button>
            <button type="button" aria-label={'Опустить референс ' + (index + 1)} disabled={disabled || index === items.length - 1} onClick={() => move(index, 1)}>↓</button>
            <button type="button" aria-label={'Убрать референс ' + (index + 1)} disabled={disabled} onClick={() => {
              if (item.file) URL.revokeObjectURL(item.url)
              change(items.filter(entry => entry.id !== item.id))
            }}>×</button>
          </div>
        </div>
      </li>)}</ol>}
  </>
}

export function App() {
  const [health, setHealth] = useState(null)
  const [summaries, setSummaries] = useState([])
  const [chats, setChats] = useState({})
  const [active, setActive] = useState('')
  const [drafts, setDrafts] = useState({})
  const [edits, setEdits] = useState({})
  const [selections, setSelections] = useState({})
  const [lang, setLang] = useState('en')
  const [job, setJob] = useState('')
  const lock = useRef(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [failedGeneration, setFailedGeneration] = useState({})
  const chat = chats[active]
  const results = chat?.messages.filter(message => message.role === 'assistant') ?? []
  const result = results.find(message => message.id === selections[active]) ?? results.at(-1)
  const editId = result && draftKey(active, result.id)
  const composerId = draftKey(active, result?.id)
  const draft = drafts[composerId] ?? {
    brief: '',
    items: (result?.references ?? []).flatMap(attachment => {
      const reference = chat.references.find(item => item.id === attachment.id)
      return reference ? [{ ...reference, role: attachment.role }] : []
    }),
  }
  const editState = edits[editId]
  const edit = editState?.values ?? {}
  const revision = editState?.revision ?? result?.revision
  const attempts = useRef(new Map())
  const field = promptKey[lang]
  const value = edit[field] ?? result?.[field] ?? ''
  const dirty = Object.keys(edit).length > 0

  function accept(updated) {
    const { messages, references, ...summary } = updated
    setChats(previous => ({ ...previous, [updated.id]: updated }))
    setSummaries(previous => [summary, ...previous.filter(item => item.id !== summary.id)]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  }

  function select(id) {
    setActive(id)
    setNotice('')
    try { localStorage.setItem('nano-banana-chat', id) } catch { /* optional preference */ }
  }

  async function checkHealth() {
    setHealth(null)
    try {
      setHealth((await api.health()).codex)
    } catch {
      setHealth({ ready: false, message: 'Локальный сервер недоступен.' })
    }
  }

  async function initialize() {
    setLoading(true)
    setError(null)
    try {
      const { chats: history } = await api.chats()
      setSummaries(history)
      let stored = ''
      try { stored = localStorage.getItem('nano-banana-chat') } catch { /* optional preference */ }
      const first = history.find(item => item.id === stored) ?? history[0]
      if (first) {
        const { chat: loaded } = await api.chat(first.id)
        accept(loaded)
        select(first.id)
      }
    } catch (failure) {
      setError({ scope: '', message: failure.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void checkHealth()
    void initialize()
  }, [])

  async function run(label, action, scope = active) {
    if (lock.current) return
    lock.current = true
    setJob(label)
    setError(null)
    setNotice('')
    try {
      await action()
    } catch (failure) {
      setError({ scope, message: failure.message, code: failure.code })
    } finally {
      lock.current = false
      setJob('')
    }
  }

  function changeDraft(key, data, initial = draft) {
    setDrafts(previous => ({
      ...previous, [key]: { ...(previous[key] ?? initial), ...data },
    }))
  }

  function forgetDraft(key) {
    setDrafts(previous => {
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  async function retry(signature, action) {
    const existing = attempts.current.get(signature)
    const key = existing ?? crypto.randomUUID()
    attempts.current.set(signature, key)
    const value = await action(key)
    attempts.current.delete(signature)
    return value
  }

  function open(id) {
    void run('Открываем чат…', async () => {
      accept((await api.chat(id)).chat)
      select(id)
    })
  }

  function createChat() {
    return retry('create:' + active, api.create)
  }

  function create() {
    void run('Создаём чат…', async () => {
      const { chat: created } = await createChat()
      if (!active && drafts[composerId]) {
        changeDraft(draftKey(created.id), draft)
        forgetDraft(composerId)
      }
      accept(created)
      select(created.id)
    })
  }

  function baseSource() {
    if (!result || (!dirty && !result.translationStale)) return undefined
    const source = dirty
      ? (Object.hasOwn(edit, field) ? lang : Object.hasOwn(edit, 'promptEn') ? 'en' : 'ru')
      : (result.sourceLang ?? lang)
    const sourceText = edit[promptKey[source]]
    if (!(sourceText ?? result[promptKey[source]])?.trim()) {
      throw new Error('Заполните актуальный исходный промпт перед доработкой.')
    }
    if (!dirty && !result.sourceLang && !window.confirm('Использовать открытый язык как источник доработки?')) return null
    return { lang: source, ...(sourceText !== undefined ? { text: sourceText } : {}) }
  }

  function generate(event) {
    event.preventDefault()
    void run('Codex готовит промпт…', async () => {
      let id = active
      let key = composerId
      try {
        const validationError = validateReferences(draft.items)
        if (validationError) throw new Error(validationError)
        const source = baseSource()
        if (source === null) return
        await validateImageDimensions(draft.items)
        if (!id) {
          const { chat: created } = await createChat()
          id = created.id
          accept(created)
          key = draftKey(id)
          changeDraft(key, draft)
          forgetDraft(composerId)
          select(id)
        }
        let items = draft.items
        const pending = items.filter(item => item.file)
        if (pending.length) {
          const signature = JSON.stringify(['upload', id, pending.map(item => item.id)])
          const { references } = await retry(signature, token => api.upload(id, pending.map(item => item.file), token))
          if (references.length !== pending.length) throw new Error('Сервер вернул неполный набор референсов.')
          const uploaded = new Map(pending.map((item, index) => [item.id, references[index]]))
          items = items.map(item => {
            if (!uploaded.has(item.id)) return item
            URL.revokeObjectURL(item.url)
            return { ...uploaded.get(item.id), role: item.role }
          })
          changeDraft(key, { items })
        }
        const payload = {
          brief: draft.brief.trim(),
          references: items.map(({ id, role }) => ({ id, role: role.trim() })),
          ...(result ? { baseMessageId: result.id, baseRevision: revision, baseSource: source } : {}),
        }
        const signature = JSON.stringify(['generate', id, payload])
        const { chat: updated } = await retry(signature, token => api.generate(id, payload, token))
        accept(updated)
        setSelections(previous => ({ ...previous, [id]: undefined }))
        forgetDraft(key)
        setFailedGeneration(previous => ({ ...previous, [id]: false }))
      } catch (failure) {
        setFailedGeneration(previous => ({ ...previous, [id]: true }))
        setError({ scope: id, message: failure.message, code: failure.code })
      }
    })
  }

  function changePrompt(text) {
    setEdits(previous => {
      const updated = { ...previous[editId]?.values }
      if (text === (result[field] ?? '')) delete updated[field]
      else updated[field] = text
      return { ...previous, [editId]: Object.keys(updated).length ? { revision, values: updated } : undefined }
    })
  }

  function clearEdits() {
    setEdits(previous => ({ ...previous, [editId]: undefined }))
  }

  function save() {
    void run('Сохраняем промпт…', async () => {
      accept((await api.save(active, result.id, { ...edit, revision, sourceLang: lang })).chat)
      clearEdits()
      setNotice('Промпт сохранён.')
    })
  }

  function translate() {
    const target = lang === 'en' ? 'ru' : 'en'
    if (Object.hasOwn(edit, promptKey[target]) &&
        !window.confirm('Заменить несохранённый текст на другом языке переводом?')) return
    if (result.translationStale && result.sourceLang && lang !== result.sourceLang && !Object.hasOwn(edit, field) &&
        !window.confirm('Открыт устаревший перевод. Использовать его как источник и заменить актуальный текст?')) return
    void run('Codex переводит промпт…', async () => {
      accept((await api.translate(active, result.id, { sourceLang: lang, text: value, revision })).chat)
      clearEdits()
      if (active === activeId.current) setLang(target)
      setNotice('Перевод обновлён.')
    })
  }

  const activeId = useRef(active)
  activeId.current = active

  function download() {
    void run('Готовим ZIP…', async () => {
      if (dirty) {
        accept((await api.save(active, result.id, { ...edit, revision, sourceLang: lang })).chat)
        clearEdits()
      }
      const blob = await api.export(active, result.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'nano-banana-' + result.id + '.zip'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('ZIP скачан.')
    })
  }

  function recoverConflict() {
    void run('Загружаем актуальную версию…', async () => {
      const { chat: latest } = await api.chat(active)
      accept(latest)
      if (!dirty) {
        setNotice('Актуальная версия загружена. Проверьте текст перед повтором.')
        return
      }
      setNotice('Актуальная версия загружена. Черновик сохранён в полях редактора.')
      setError({ scope: active, code: 'REVIEW_CONFLICT', message: 'Черновик основан на старой версии. Сверьте правки перед повтором.' })
    })
  }

  function rebaseEdits() {
    if (!window.confirm('Применить поля черновика поверх актуальной версии при следующем сохранении?')) return
    setEdits(previous => ({
      ...previous, [editId]: { ...previous[editId], revision: result.revision },
    }))
    setError(null)
    setNotice('Черновик готов к повторному сохранению.')
  }

  const visibleError = error && (!error.scope || error.scope === active)
  const stale = result?.translationStale || dirty
  const authorized = health?.ready === true

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">✳</span><div>Nano Banana<small>Prompt Studio</small></div></div>
      <button className="new-chat" type="button" onClick={create} disabled={Boolean(job) || loading}><span aria-hidden="true">＋</span> Новый чат</button>
      <nav aria-label="История чатов">
        <h2>История</h2>
        {loading && <p>Загрузка чатов…</p>}
        {!loading && summaries.length === 0 && <p>Здесь появятся ваши чаты.</p>}
        {summaries.map(summary => <button key={summary.id} className="chat-link" aria-current={summary.id === active ? 'page' : undefined}
          disabled={!chats[summary.id] && Boolean(job)} onClick={() => open(summary.id)}>
          <span>{summary.title || 'Новый чат'}</span><time dateTime={summary.updatedAt}>{date.format(new Date(summary.updatedAt))}</time>
        </button>)}
      </nav>
      <div className="connection">
        <div><span className={'dot' + (authorized ? ' ready' : '')} />{health ? (authorized ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'}</div>
        {health && !authorized && <><p>{health.message}</p><button className="text-button" onClick={checkHealth}>Проверить снова</button></>}
      </div>
    </aside>

    <main>
      <header className="workspace-heading">
        <p>Рабочее пространство</p>
        <h1>{chat?.title || 'Новый чат'}</h1>
      </header>
      <div className="feedback" aria-live="polite">{job || (loading ? 'Восстанавливаем историю…' : notice)}</div>
      {visibleError && <div className="error" role="alert">{error.message}{!error.scope && summaries.length === 0 &&
        <button onClick={() => { void initialize(); void checkHealth() }}>Обновить историю</button>}
        {error.code === 'EDIT_CONFLICT' && <button disabled={Boolean(job)} onClick={recoverConflict}>Загрузить актуальную версию</button>}
        {error.code === 'REVIEW_CONFLICT' && <>
          <details><summary>Актуальные тексты на сервере</summary><p lang="en">{result.promptEn}</p><p lang="ru">{result.promptRu}</p></details>
          <button onClick={rebaseEdits}>Оставить правки</button>
          <button onClick={() => { clearEdits(); setError(null) }}>Сбросить правки</button>
        </>}
      </div>}
      <div className="workspace">
        <form className="panel composer" onSubmit={generate}>
          <header className="panel-heading"><span aria-hidden="true">✎</span><h2>Запрос</h2></header>
          <div className="panel-body">
            <label className="label" htmlFor="brief">Бриф</label>
            <textarea id="brief" placeholder="Что должно быть на изображении? Опишите сцену, детали и настроение." value={draft.brief}
              maxLength={30_000} disabled={Boolean(job) || loading} onChange={event => changeDraft(composerId, { brief: event.target.value })} />
            <div className="reference-heading"><h3>Референсы</h3>{draft.items.length > 0 && <span>{draft.items.length}</span>}</div>
            <p>PNG, JPEG, WebP · до 12 файлов, 10 МиБ и 25 Мп на файл, 40 МиБ всего</p>
            <References items={draft.items} change={items => changeDraft(composerId, { items })} disabled={Boolean(job) || loading}
              reportError={message => setError(message ? { scope: active, message } : null)} />
            <button className="primary generate" disabled={!authorized || !draft.brief.trim() || Boolean(job) || loading}>
              <span aria-hidden="true">✦</span> {failedGeneration[active] ? 'Повторить генерацию' : 'Создать промпт'}
            </button>
          </div>
        </form>
        <section className="panel result" aria-labelledby="result-heading">
          <header className="panel-heading"><span aria-hidden="true">✦</span><h2 id="result-heading">Промпт</h2></header>
          {result ? <div className="panel-body result-body">
            {results.length > 1 && <label className="version">Версия
              <select disabled={Boolean(job)} value={result.id} onChange={event => {
                const id = event.target.value
                setSelections(previous => ({ ...previous, [active]: id }))
                setError(null)
                setNotice(drafts[composerId] ? 'Черновик оставлен у предыдущей версии промпта.' : '')
              }}>{results.map((item, index) => <option key={item.id} value={item.id}>Промпт {index + 1}</option>)}</select>
            </label>}
            <div className="result-toolbar">
              <div className="languages" role="group" aria-label="Язык промпта">
                <button type="button" aria-pressed={lang === 'en'} disabled={Boolean(job)} onClick={() => setLang('en')}>EN</button>
                <button type="button" aria-pressed={lang === 'ru'} disabled={Boolean(job)} onClick={() => setLang('ru')}>RU</button>
              </div>
              <button type="button" disabled={!value || Boolean(job)} onClick={() => run('Копируем…', async () => {
                await navigator.clipboard.writeText(value)
                setNotice('Промпт скопирован.')
              })}>Копировать</button>
            </div>
            {stale && <p className="stale" role="status">{dirty ? 'Есть несохранённые изменения. Перевод может быть устаревшим.' : 'Перевод устарел.'}</p>}
            <textarea className="prompt-text" aria-label={lang === 'en' ? 'Промпт на английском' : 'Промпт на русском'}
              lang={lang} maxLength={50_000} value={value} disabled={Boolean(job)} onChange={event => changePrompt(event.target.value)} />
            <div className="result-actions">
              <button disabled={!authorized || !value.trim() || Boolean(job)} onClick={translate}>
                {lang === 'en' ? 'Перевести на русский' : 'Перевести на английский'}</button>
              <button disabled={!dirty || Boolean(job)} onClick={save}>Сохранить</button>
              <button className="primary" disabled={Boolean(job)} onClick={download}>Скачать ZIP</button>
            </div>
            {result.assumptionsRu?.length > 0 && <details><summary>Допущения Codex</summary><ul>{result.assumptionsRu.map((item, index) =>
              <li key={index}>{item}</li>)}</ul></details>}
          </div> : <div className="empty-result">
            <span aria-hidden="true">✦</span>
            <h3>{loading ? 'Загрузка чата' : 'Промпт пока пуст'}</h3>
            {!loading && <p>Опишите задачу в брифе. Здесь появятся английская и русская версии промпта.</p>}
          </div>}
        </section>
      </div>
      {chat?.messages.length > 0 && <details className="history">
        <summary>История запросов</summary>
        <ol>{chat.messages.filter(message => message.role === 'user').map(message =>
          <li key={message.id}><time dateTime={message.createdAt}>{date.format(new Date(message.createdAt))}</time><p>{message.text}</p></li>)}</ol>
      </details>}
    </main>
  </div>
}
