'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChatList, Navigation } from './navigation/Navigation'
import { Settings, useStudioScreen, useStudioSettings } from './settings/Settings'
import { api, studioFeatures } from './api'
import { Refinement } from './features/Refinement'
import { PackageTransfer } from './features/PackageTransfer'
import { StudioBrand, EmptyPrompt, PromptSources } from './creative/Studio'
import { Icon } from './creative/Icon'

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
  const picker = useRef(null)
  const cards = useRef(null)
  const pendingFocus = useRef(null)
  const dragDepth = useRef(0)
  const roleList = useId()
  const [orderNotice, setOrderNotice] = useState('')
  const [dragging, setDragging] = useState(false)

  useLayoutEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const card = cards.current?.children[target.index]
    const action = card?.querySelector(`[data-action="${target.action}"]:enabled`)
    const control = action ?? card?.querySelector('input:enabled') ?? picker.current
    control?.focus()
  }, [items])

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
    pendingFocus.current = { index: index + offset, action: offset < 0 ? 'up' : 'down' }
    setOrderNotice(`«${item.name}»: позиция ${index + offset + 1} из ${items.length}.`)
    change(reordered)
  }

  return <>
    <div className={'drop' + (dragging ? ' dragging' : '')}
      onDragEnter={event => {
        if (disabled || !Array.from(event.dataTransfer.types).includes('Files')) return
        dragDepth.current += 1
        setDragging(true)
      }}
      onDragOver={event => {
        event.preventDefault()
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragging(false)
      }}
      onDrop={event => {
        event.preventDefault()
        dragDepth.current = 0
        setDragging(false)
        if (!disabled) add(event.dataTransfer.files)
      }}>
      <button className="quiet" ref={picker} type="button" onClick={() => input.current.click()} disabled={disabled}>
        <Icon name="add" /> Добавить референсы
      </button>
      <input ref={input} type="file" multiple accept={imageTypes.join(',')} hidden onChange={event => {
        add(event.target.files)
        event.target.value = ''
      }} />
    </div>
    <datalist id={roleList}>{roles.map(role => <option key={role} value={role} />)}</datalist>
    <p className="sr-only" role="status">{orderNotice}</p>
    <div className="reference-grid">
      {items.length > 0 && <ol className="references" ref={cards}>{items.map((item, index) =>
        <li className="reference" key={item.id}>
          <div className="preview"><img src={item.url} alt="" /><span aria-hidden="true">{index + 1}</span></div>
          <div className="reference-body">
            <span className="file-name">{item.name}</span>
            <label className="reference-role">Роль
              <input list={roleList} maxLength={60} aria-label={'Роль референса ' + (index + 1)} value={item.role}
                disabled={disabled} onChange={event => change(items.map(entry =>
                  entry.id === item.id ? { ...entry, role: event.target.value } : entry))} />
            </label>
            <div className="reference-actions">
              <button className="quiet" type="button" data-action="up" aria-label={'Поднять референс ' + (index + 1)} disabled={disabled || index === 0} onClick={() => move(index, -1)}><Icon name="up" /></button>
              <button className="quiet" type="button" data-action="down" aria-label={'Опустить референс ' + (index + 1)} disabled={disabled || index === items.length - 1} onClick={() => move(index, 1)}><Icon name="down" /></button>
              <button type="button" data-action="remove" aria-label={'Убрать референс ' + (index + 1)} disabled={disabled} onClick={() => {
                pendingFocus.current = { index: Math.min(index, items.length - 2), action: 'remove' }
                setOrderNotice(`«${item.name}» удалён. Референсов: ${items.length - 1}.`)
                if (item.file) URL.revokeObjectURL(item.url)
                change(items.filter(entry => entry.id !== item.id))
              }}><Icon name="close" /></button>
            </div>
          </div>
        </li>)}</ol>}
    </div>
  </>
}

export function App() {
  const [screen, setScreen] = useStudioScreen()
  const preferences = useStudioSettings()
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('embed') !== 'mosaic-nano-banana') return
    const localOrigin = new URL(window.location.href).origin
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(localOrigin.replace(/^https?:\/\//, ''))) return
    const channel = 'mosaic-nano-banana'
    const sendReady = () => window.parent?.postMessage({ channel, type: 'studio:ready' }, localOrigin)
    const onMessage = event => {
      if (event.origin !== localOrigin || event.data?.channel !== channel) return
      if (event.data.type !== 'host:theme') return
      document.documentElement.style.setProperty('--mosaic-accent', event.data.primaryColor || '')
    }
    sendReady()
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  const workspaceTitle = useRef(null)
  const briefInput = useRef(null)
  const focusWorkspace = useRef(false)
  const generateHintId = useId()

  const [health, setHealth] = useState(null)
  const [summaries, setSummaries] = useState([])
  const [chats, setChats] = useState({})
  const [active, setActive] = useState('')
  const [drafts, setDrafts] = useState({})
  const [edits, setEdits] = useState({})
  const [selections, setSelections] = useState({})
  const [lang, setLang] = useState('en')
  const [listError, setListError] = useState('')
  useEffect(() => { setLang(preferences.settings.language) }, [preferences.settings.language])
  const [job, setJob] = useState('')
  const lock = useRef(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [failedGeneration, setFailedGeneration] = useState({})
  const chat = chats[active]
  const results = chat?.messages.filter(message => message.role === 'assistant') ?? []
  const result = results.find(message => message.id === selections[active]) ?? results.at(-1)
  useLayoutEffect(() => {
    if (job || screen !== 'editor' || !focusWorkspace.current) return
    focusWorkspace.current = false
    const target = result ? workspaceTitle : briefInput
    target.current?.focus()
  }, [active, job, screen, result])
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
      const available = history.filter(item => !item.archived)
      const first = available.find(item => item.id === stored) ?? available[0]
      if (first) {
        const { chat: loaded } = await api.chat(first.id)
        accept(loaded)
        select(first.id)
      } else select('')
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
      setLang(preferences.settings.language)
      setScreen('editor')
      focusWorkspace.current = true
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
      setScreen('editor')
      focusWorkspace.current = true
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
        setLang(preferences.settings.language)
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
    void run('Codex переводит промпт…', () => translatePrompt(lang, value))
  }

  async function translatePrompt(sourceLang, text) {
    const payload = { sourceLang, text, revision }
    const signature = JSON.stringify(['translate', active, result.id, payload])
    const translated = await retry(signature, key => api.translate(active, result.id, payload, key))
    accept(translated.chat)
    clearEdits()
    if (active === activeId.current) setLang(sourceLang === 'en' ? 'ru' : 'en')
    setNotice('Перевод обновлён.')
  }

  const activeId = useRef(active)
  activeId.current = active

  async function saveForTransfer() {
    if (!dirty) return
    accept((await api.save(active, result.id, { ...edit, revision, sourceLang: lang })).chat)
    clearEdits()
    setNotice('Правки сохранены.')
  }

  async function translateForTransfer(sourceLang) {
    const target = sourceLang === 'en' ? 'ru' : 'en'
    if (Object.hasOwn(edit, promptKey[target]) &&
        !window.confirm('Заменить несохранённый текст переводом?')) return false
    const text = edit[promptKey[sourceLang]] ?? result[promptKey[sourceLang]]
    if (!text.trim()) throw new Error('Введите исходный текст для перевода.')
    await translatePrompt(sourceLang, text)
    return true
  }

  function downloadPackage(blob) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'nano-banana-' + result.id + '.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('Скачивание началось.')
  }

  function acceptRefinement({ chat: updated, messageId }) {
    accept(updated)
    setLang(preferences.settings.language)
    setSelections(previous => ({ ...previous, [updated.id]: messageId }))
    setNotice('Уточнение сохранено.')
  }

  function recoverConflict() {
    void run('Загружаем актуальную версию…', async () => {
      const { chat: latest } = await api.chat(active)
      setSelections(previous => ({ ...previous, [active]: result.id }))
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
  const authorized = health?.ready === true

  const belongsTo = (key, id) => JSON.parse(key)[0] === id
  const hasDraft = id => Object.keys(drafts).some(key => belongsTo(key, id)) ||
    Object.entries(edits).some(([key, edit]) => edit && belongsTo(key, id))
  async function manage(id, patch) {
    if (lock.current) return false
    lock.current = true
    setJob('Сохраняем чат…')
    setListError('')
    try {
      accept((await api.manageChat(id, patch)).chat)
      if (id === active && patch.archived) select('')
      return true
    } catch (failure) {
      setListError(failure.message)
      return false
    } finally {
      lock.current = false
      setJob('')
    }
  }
  async function remove(id) {
    if (lock.current) return false
    lock.current = true
    setJob('Удаляем чат…')
    setListError('')
    try {
      await api.deleteChat(id)
      for (const [key, draft] of Object.entries(drafts)) {
        if (belongsTo(key, id)) {
          for (const item of draft.items) if (item.file) URL.revokeObjectURL(item.url)
        }
      }
      const without = (state, matches) => Object.fromEntries(Object.entries(state).filter(([key]) => !matches(key)))
      setDrafts(previous => without(previous, key => belongsTo(key, id)))
      setEdits(previous => without(previous, key => belongsTo(key, id)))
      setChats(previous => without(previous, key => key === id))
      setSelections(previous => without(previous, key => key === id))
      setFailedGeneration(previous => without(previous, key => key === id))
      setSummaries(previous => previous.filter(item => item.id !== id))
      if (active === id) select('')
      return true
    } catch (failure) {
      setListError(failure.message)
      return false
    } finally {
      lock.current = false
      setJob('')
    }
  }

  return <div className="shell">
    <header className="studio-masthead">
      <StudioBrand />
      <Navigation screen={screen} setScreen={setScreen} />
      <div className="connection">
        <div role="status"><span aria-hidden="true" className={'dot' + (authorized ? ' ready' : '')} />{health ? (authorized ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'}</div>
        {health && !authorized && <button className="quiet" onClick={checkHealth}>Проверить снова</button>}
      </div>
    </header>

    <div className="studio-layout">
      <aside className="studio-sidebar" aria-labelledby="chat-history">
        <h2 id="chat-history" tabIndex={-1}>История чатов</h2>
        {listError && <p role="alert">{listError}</p>}
        <ChatList summaries={summaries} active={active} busy={Boolean(job)} loading={loading}
          error={!error?.scope ? error?.message : undefined} retry={initialize} hasDraft={hasDraft}
          open={open} manage={manage} remove={remove} create={create} />
      </aside>
    {screen === 'settings' && <main className="studio-subpage studio-settings-page">
      <Settings preferences={preferences} health={health} checkHealth={checkHealth} openChats={() => document.getElementById('chat-history')?.focus()} />
    </main>}
    <main hidden={screen !== 'editor'} className="studio-main" data-has-result={Boolean(result)}>
      <div className="workspace">
        <header className="workspace-heading">
          <h1 ref={workspaceTitle} tabIndex={-1} title={result ? chat?.title : undefined}>{result ? chat.title : 'Что в кадре?'}</h1>
        </header>
        {(result || job || loading) && <div className="studio-output">
          <section className="panel result" aria-labelledby="result-heading" aria-busy={loading}>
            <header className="panel-heading"><h2 id="result-heading">Промпт</h2></header>
            {result ? <div className="panel-body result-body">
              <div className="result-toolbar">
                {results.length > 1 && <label className="version"><span>Версия</span>
                  <select disabled={Boolean(job)} value={result.id} onChange={event => {
                    const id = event.target.value
                    setSelections(previous => ({ ...previous, [active]: id }))
                    setError(null)
                    setNotice(drafts[composerId] ? 'Черновик оставлен у предыдущей версии промпта.' : '')
                  }}>{results.map((item, index) => <option key={item.id} value={item.id}>Промпт {index + 1}</option>)}</select>
                </label>}
                <div className="languages studio-segments" role="group" aria-label="Язык промпта">
                  <button type="button" aria-pressed={lang === 'en'} disabled={Boolean(job)} onClick={() => setLang('en')}>EN</button>
                  <button type="button" aria-pressed={lang === 'ru'} disabled={Boolean(job)} onClick={() => setLang('ru')}>RU</button>
                </div>
                <button className="quiet" type="button" disabled={!value || Boolean(job)} onClick={() => run('Копируем…', async () => {
                  await navigator.clipboard.writeText(value)
                  setNotice('Промпт скопирован.')
                })}><Icon name="copy" /> <span className="copy-label">Копировать</span></button>
              </div>
              {dirty && <p className="stale" role="status">Есть несохранённые изменения.</p>}
              {result.translationStale && <p className="stale" role="status">Перевод устарел.</p>}
              <textarea className="prompt-text" aria-label={lang === 'en' ? 'Промпт на английском' : 'Промпт на русском'}
                lang={lang} maxLength={50_000} value={value} disabled={Boolean(job)} onChange={event => changePrompt(event.target.value)} />
              <div className="result-actions">
                <button disabled={!dirty || Boolean(job)} onClick={save}>Сохранить</button>
                <button disabled={!authorized || !value.trim() || Boolean(job)} onClick={translate}>
                  {lang === 'en' ? 'Перевести на русский' : 'Перевести на английский'}</button>
                <Refinement key={'refinement-' + editId} api={studioFeatures} chatId={active} base={result}
                  references={result.references.map(({ id, role }) => ({
                    id, role, name: chat.references.find(item => item.id === id)?.name ?? id,
                  }))}
                  versionLabel={'Промпт ' + (results.indexOf(result) + 1)}
                  disabled={!authorized || dirty || Boolean(job)} run={run} onApplied={acceptRefinement} />
              </div>
              {dirty && <p>Сохраните изменения, чтобы уточнить эту версию.</p>}
              <PackageTransfer key={'package-' + editId} api={studioFeatures} chatId={active} messageId={result.id}
                disabled={Boolean(job)} dirty={dirty} canTranslate={authorized} run={run}
                beforeInspect={saveForTransfer} onTranslate={translateForTransfer} onDownload={downloadPackage} />
              <PromptSources result={result} messages={chat.messages} />
              {result.assumptionsRu?.length > 0 && <details><summary>Что добавила модель</summary><ul>{result.assumptionsRu.map((item, index) =>
                <li key={index}>{item}</li>)}</ul></details>}
            </div> : <EmptyPrompt loading={loading} />}
          </section>
        </div>}
        <div className="studio-input">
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
          <form className="panel composer" aria-busy={loading} onSubmit={generate}>
            <div className="panel-body">
              <label className="sr-only" htmlFor="brief">Идея для кадра</label>
              <textarea ref={briefInput} id="brief" placeholder="Опишите сцену, свет или настроение…" value={draft.brief}
                disabled={Boolean(job) || loading} maxLength={30_000} onChange={event => changeDraft(composerId, { brief: event.target.value })} />
              <div className="composer-references">
                <References key={composerId} items={draft.items} change={items => changeDraft(composerId, { items })}
                  disabled={Boolean(job) || loading} reportError={message => setError(message ? { scope: active, message } : null)} />
              </div>
              <button className="primary generate" aria-describedby={generateHintId}
                disabled={!authorized || !draft.brief.trim() || Boolean(job) || loading}>
                {failedGeneration[active] ? 'Повторить генерацию' : 'Собрать промпт'} <Icon name="arrow" />
              </button>
              <p className="generate-hint" id={generateHintId}>
                {loading ? 'Загружаем чат…' : job ? '' : !health ? 'Проверяем подключение Codex…' :
                  !authorized ? 'Для сборки промпта нужен Codex.' : ''}
              </p>
            </div>
          </form>
        </div>
        {!result && <div className="studio-art" aria-hidden="true"><span /></div>}
      </div>
      {chat?.messages.length > 0 && <details className="history">
        <summary>История запросов</summary>
        <ol>{chat.messages.filter(message => message.role === 'user').map(message =>
          <li key={message.id}><time dateTime={message.createdAt}>{date.format(new Date(message.createdAt))}</time><p>{message.text}</p></li>)}</ol>
      </details>}
    </main>
    </div>
  </div>
}
