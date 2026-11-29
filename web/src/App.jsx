import React, { useEffect, useId, useRef, useState } from 'react'
import { api, studioFeatures } from './api'
import { Refinement } from './features/Refinement'
import { PackageTransfer } from './features/PackageTransfer'

const emptyDraft = { brief: '', items: [] }
const roles = ['персонаж', 'композиция', 'свет', 'стиль', 'фон']
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' })
const promptKey = { en: 'promptEn', ru: 'promptRu' }

function References({ items, change, disabled }) {
  const input = useRef(null)
  const roleList = useId()
  const [dragging, setDragging] = useState(false)

  function add(files) {
    const images = Array.from(files).filter(file => file.type.startsWith('image/'))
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
      <input ref={input} type="file" multiple accept="image/*" hidden onChange={event => {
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
          <input list={roleList} placeholder="Роль" aria-label={'Роль референса ' + (index + 1)} value={item.role}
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
  const previousAttachments = results.at(-1)?.references ?? []
  const draft = drafts[active] ?? {
    brief: '',
    items: previousAttachments.flatMap(attachment => {
      const reference = chat.references.find(item => item.id === attachment.id)
      return reference ? [{ ...reference, role: attachment.role }] : []
    }),
  }
  const result = results.find(message => message.id === selections[active]) ?? results.at(-1)
  const editId = result && JSON.stringify([active, result.id])
  const edit = edits[editId] ?? {}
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
      setError({ scope, message: failure.message })
    } finally {
      lock.current = false
      setJob('')
    }
  }

  function changeDraft(id, data) {
    setDrafts(previous => ({
      ...previous, [id]: { ...(previous[id] ?? (id === active ? draft : emptyDraft)), ...data },
    }))
  }

  function open(id) {
    if (chats[id]) {
      select(id)
    } else {
      void run('Открываем чат…', async () => {
        accept((await api.chat(id)).chat)
        select(id)
      })
    }
  }

  function create() {
    void run('Создаём чат…', async () => {
      const { chat: created } = await api.create()
      if (!active && drafts['']) {
        changeDraft(created.id, draft)
        setDrafts(previous => ({ ...previous, '': emptyDraft }))
      }
      accept(created)
      select(created.id)
    })
  }

  function generate(event) {
    event.preventDefault()
    void run('Codex готовит промпт…', async () => {
      let id = active
      try {
        if (!id) {
          const { chat: created } = await api.create()
          id = created.id
          accept(created)
          changeDraft(id, draft)
          setDrafts(previous => ({ ...previous, '': emptyDraft }))
          select(id)
        }
        let items = draft.items
        const pending = items.filter(item => item.file)
        if (pending.length) {
          const { references } = await api.upload(id, pending.map(item => item.file))
          if (references.length !== pending.length) throw new Error('Сервер вернул неполный набор референсов.')
          const uploaded = new Map(pending.map((item, index) => [item.id, references[index]]))
          items = items.map(item => {
            if (!uploaded.has(item.id)) return item
            URL.revokeObjectURL(item.url)
            return { ...uploaded.get(item.id), role: item.role }
          })
          changeDraft(id, { items })
        }
        const { chat: updated } = await api.generate(id, {
          brief: draft.brief.trim(),
          references: items.map(({ id, role }) => ({ id, role: role.trim() })),
          ...(result ? { baseMessageId: result.id } : {}),
        })
        accept(updated)
        setSelections(previous => ({ ...previous, [id]: undefined }))
        changeDraft(id, { brief: '' })
        setFailedGeneration(previous => ({ ...previous, [id]: false }))
      } catch (failure) {
        setFailedGeneration(previous => ({ ...previous, [id]: true }))
        setError({ scope: id, message: failure.message })
      }
    })
  }

  function changePrompt(text) {
    setEdits(previous => {
      const updated = { ...previous[editId] }
      if (text === (result[field] ?? '')) delete updated[field]
      else updated[field] = text
      return { ...previous, [editId]: updated }
    })
  }

  function clearEdits() {
    setEdits(previous => ({ ...previous, [editId]: {} }))
  }

  function save() {
    void run('Сохраняем промпт…', async () => {
      accept((await api.save(active, result.id, edit)).chat)
      clearEdits()
      setNotice('Промпт сохранён.')
    })
  }

  function translate() {
    const target = lang === 'en' ? 'ru' : 'en'
    if (Object.hasOwn(edit, promptKey[target]) &&
        !window.confirm('Заменить несохранённый текст на другом языке переводом?')) return
    void run('Codex переводит промпт…', async () => {
      accept((await api.translate(active, result.id, { sourceLang: lang, text: value })).chat)
      clearEdits()
      if (active === activeId.current) setLang(target)
      setNotice('Перевод обновлён.')
    })
  }

  const activeId = useRef(active)
  activeId.current = active

  async function saveForTransfer() {
    if (!dirty) return
    accept((await api.save(active, result.id, { ...edit, revision: result.revision, sourceLang: lang })).chat)
    clearEdits()
  }

  async function translateForTransfer(sourceLang) {
    const target = sourceLang === 'en' ? 'ru' : 'en'
    if (Object.hasOwn(edit, promptKey[target]) &&
        !window.confirm('Заменить несохранённый текст переводом?')) return false
    const field = promptKey[sourceLang]
    const text = edit[field] ?? result[field]
    if (!text.trim()) throw new Error('Введите исходный текст для перевода.')
    accept((await api.translate(active, result.id, { sourceLang, text, revision: result.revision })).chat)
    clearEdits()
    setNotice('Перевод обновлён.')
  }

  function downloadPackage(blob) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'nano-banana-' + result.id + '.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('ZIP скачан.')
  }

  function acceptRefinement({ chat: updated, messageId }) {
    accept(updated)
    setSelections(previous => ({ ...previous, [updated.id]: messageId }))
    setNotice('Уточнение сохранено.')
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
        <button onClick={() => { void initialize(); void checkHealth() }}>Обновить историю</button>}</div>}
      <div className="workspace">
        <form className="panel composer" onSubmit={generate}>
          <header className="panel-heading"><span aria-hidden="true">✎</span><h2>Запрос</h2></header>
          <div className="panel-body">
            <label className="label" htmlFor="brief">Бриф</label>
            <textarea id="brief" placeholder="Что должно быть на изображении? Опишите сцену, детали и настроение." value={draft.brief}
              disabled={Boolean(job) || loading} onChange={event => changeDraft(active, { brief: event.target.value })} />
            <div className="reference-heading"><h3>Референсы</h3>{draft.items.length > 0 && <span>{draft.items.length}</span>}</div>
            <References items={draft.items} change={items => changeDraft(active, { items })} disabled={Boolean(job) || loading} />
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
              lang={lang} value={value} disabled={Boolean(job)} onChange={event => changePrompt(event.target.value)} />
            <div className="result-actions">
              <button disabled={!authorized || !value.trim() || Boolean(job)} onClick={translate}>
                {lang === 'en' ? 'Перевести на русский' : 'Перевести на английский'}</button>
              <button disabled={!dirty || Boolean(job)} onClick={save}>Сохранить</button>
            </div>
            {dirty && <p>Сохраните изменения, чтобы уточнить эту версию.</p>}
            <Refinement key={'refinement-' + editId} api={studioFeatures} chatId={active} base={result}
              references={result.references.map(({ id, role }) => ({
                id, role, name: chat.references.find(item => item.id === id)?.name ?? id,
              }))}
              versionLabel={'Промпт ' + (results.indexOf(result) + 1)}
              disabled={!authorized || dirty || Boolean(job)} run={run} onApplied={acceptRefinement} />
            <PackageTransfer key={'package-' + editId} api={studioFeatures} chatId={active} messageId={result.id}
              disabled={Boolean(job)} canTranslate={authorized} run={run}
              beforeInspect={saveForTransfer} onTranslate={translateForTransfer} onDownload={downloadPackage} />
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
