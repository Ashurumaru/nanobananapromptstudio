'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChatList, Confirmation, Navigation } from './navigation/Navigation'
import { Settings, useStudioScreen, useStudioSettings } from './settings/Settings'
import { api, studioFeatures } from './api'
import { Refinement } from './features/Refinement'
import { PackageTransfer } from './features/PackageTransfer'
import * as StudioUI from './creative/Studio'
import { Icon } from './creative/Icon'

const { StudioBrand, EmptyPrompt, PromptSources } = StudioUI

const BentoCard = StudioUI.BentoCard ?? function BentoCardFallback({
  as: Component = 'section',
  className = '',
  span = 1,
  col,
  row,
  title,
  subtitle,
  badge,
  actions,
  id,
  children,
  style,
  ...rest
}) {
  const colSpan = col ?? span
  const classes = ['bento-card', colSpan ? `bento-col-${colSpan}` : '', className].filter(Boolean).join(' ')
  const mergedStyle = row ? { ...style, gridRow: `span ${row}` } : style
  return (
    <Component id={id} className={classes} style={mergedStyle} {...rest}>
      {(title || subtitle || badge || actions) && (
        <header className="bento-card-header">
          <div className="bento-card-title-wrap">
            {title && <h2 className="bento-card-title">{title}</h2>}
            {subtitle && <p className="bento-card-subtitle">{subtitle}</p>}
          </div>
          {badge && <span className="bento-badge">{badge}</span>}
          {actions && <div className="bento-card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </Component>
  )
}

const roles = ['персонаж', 'композиция', 'свет', 'стиль', 'фон']
const aspectRatios = [
  { value: '', label: 'Авто' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '4:5', label: '4:5' },
  { value: '3:2', label: '3:2' },
]
const formatModes = [
  { value: 'natural', label: 'Связный текст' },
  { value: 'sections', label: 'По разделам' },
]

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

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall back to execCommand when Clipboard API is unavailable or blocked.
    }
  }
  const probe = document.createElement('textarea')
  probe.value = text
  probe.setAttribute('readonly', '')
  probe.style.position = 'fixed'
  probe.style.top = '-9999px'
  probe.style.left = '-9999px'
  document.body.appendChild(probe)
  probe.select()
  probe.setSelectionRange(0, text.length)
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  } finally {
    probe.remove()
  }
  return copied
}

function References({ items, change, disabled, reportError, inputRef }) {
  const fallbackInput = useRef(null)
  const fileInput = inputRef ?? fallbackInput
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
    pendingFocus.current = { index: index + offset, action: offset < 0 ? 'left' : 'right' }
    setOrderNotice(`«${item.name}»: позиция ${index + offset + 1} из ${items.length}.`)
    change(reordered)
  }

  return <>
    <div className={'drop bento-drop' + (dragging ? ' dragging' : '')}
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
      <button className="quiet" ref={picker} type="button" onClick={() => fileInput.current?.click()} disabled={disabled}>
        <Icon name="add" /> Добавить референсы
      </button>
      <span className="upload-hint">PNG, JPEG или WebP, до {maxFiles} файлов (макс. 10 МиБ/файл)</span>
      <input ref={fileInput} type="file" multiple accept={imageTypes.join(',')} hidden onChange={event => {
        add(event.target.files)
        event.target.value = ''
      }} />
    </div>
    <datalist id={roleList}>{roles.map(role => <option key={role} value={role} />)}</datalist>
    <p className="sr-only" role="status">{orderNotice}</p>
    {items.length > 0 && <ol className="bento-refs-grid references" ref={cards}>{items.map((item, index) =>
      <li className="bento-ref-card reference" key={item.id}>
        <div className="preview"><img src={item.url} alt="" /><span aria-hidden="true">{index + 1}</span></div>
        <div className="reference-body">
          <span className="file-name" title={item.name}>{item.name}</span>
          <label className="reference-role">Роль
            <input list={roleList} maxLength={60} aria-label={'Роль референса ' + (index + 1)} value={item.role}
              placeholder="персонаж, свет…" disabled={disabled} onChange={event => change(items.map(entry =>
                entry.id === item.id ? { ...entry, role: event.target.value } : entry))} />
          </label>
          <div className="reference-actions">
            <button className="quiet" type="button" data-action="left" aria-label={'Переместить референс ' + (index + 1) + ' влево'} disabled={disabled || index === 0} onClick={() => move(index, -1)}><Icon name="left" /></button>
            <button className="quiet" type="button" data-action="right" aria-label={'Переместить референс ' + (index + 1) + ' вправо'} disabled={disabled || index === items.length - 1} onClick={() => move(index, 1)}><Icon name="right" /></button>
            <button className="quiet" type="button" data-action="remove" aria-label={'Убрать референс ' + (index + 1)} disabled={disabled} onClick={() => {
              pendingFocus.current = { index: Math.min(index, items.length - 2), action: 'remove' }
              setOrderNotice(`«${item.name}» удалён. Референсов: ${items.length - 1}.`)
              if (item.file) URL.revokeObjectURL(item.url)
              change(items.filter(entry => entry.id !== item.id))
            }}><Icon name="close" /></button>
          </div>
        </div>
      </li>)}</ol>}
  </>
}

export function App() {
  const [screen, setScreen] = useStudioScreen()
  const preferences = useStudioSettings()
  const workspaceTitle = useRef(null)
  const briefInput = useRef(null)
  const pickerInput = useRef(null)
  const focusWorkspace = useRef(false)
  const pendingHistoryFocus = useRef(false)
  const confirmResolver = useRef(null)
  const copyTimer = useRef(null)
  const generateHintId = useId()
  const historyPanelId = useId()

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
  const [copied, setCopied] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [confirmDialog, setConfirmDialog] = useState(null)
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

  useLayoutEffect(() => {
    if (screen !== 'editor' || !pendingHistoryFocus.current) return
    pendingHistoryFocus.current = false
    const node = document.getElementById('chat-history')
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' })
      node.focus({ preventScroll: true })
    }
  }, [screen, sidebarOpen])

  useEffect(() => () => {
    clearTimeout(copyTimer.current)
    confirmResolver.current?.(false)
    confirmResolver.current = null
  }, [])

  const editId = result && draftKey(active, result.id)
  const composerId = draftKey(active, result?.id)
  const draft = drafts[composerId] ?? {
    brief: '',
    ratio: '',
    items: (result?.references ?? []).flatMap(attachment => {
      const reference = chat?.references.find(item => item.id === attachment.id)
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

  function askConfirmation({ title, message, action = 'Продолжить' }) {
    return new Promise(resolve => {
      confirmResolver.current?.(false)
      confirmResolver.current = resolve
      setConfirmDialog({ title, message, action })
    })
  }

  function settleConfirmation(accepted) {
    const resolve = confirmResolver.current
    confirmResolver.current = null
    setConfirmDialog(null)
    resolve?.(accepted)
  }

  function openChatsFromSettings() {
    pendingHistoryFocus.current = true
    setSidebarOpen(true)
    setScreen('editor')
  }

  function accept(updated) {
    const { messages, references, ...summary } = updated
    setChats(previous => ({ ...previous, [updated.id]: updated }))
    setSummaries(previous => [summary, ...previous.filter(item => item.id !== summary.id)]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  }

  function select(id) {
    setActive(id)
    setNotice('')
    setCopied(false)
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
    const resultValue = await action(key)
    attempts.current.delete(signature)
    return resultValue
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
    return { lang: source, ...(sourceText !== undefined ? { text: sourceText } : {}) }
  }

  async function generate(event) {
    event.preventDefault()
    if (lock.current) return
    const validationError = validateReferences(draft.items)
    if (validationError) {
      setError({ scope: active, message: validationError })
      return
    }
    if (result && !dirty && result.translationStale && !result.sourceLang) {
      const accepted = await askConfirmation({
        title: 'Использовать открытый язык?',
        message: 'Перевод результата устарел, а исходный язык не зафиксирован. Использовать открытый язык как источник доработки?',
        action: 'Использовать',
      })
      if (!accepted) return
    }
    void run('Codex готовит промпт…', async () => {
      let id = active
      let key = composerId
      try {
        const source = baseSource()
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
        const rawBrief = draft.brief.trim()
        const submittedBrief = draft.ratio && !rawBrief.includes(draft.ratio)
          ? `${rawBrief}\nСоотношение сторон: ${draft.ratio}`
          : rawBrief
        const payload = {
          brief: submittedBrief,
          references: items.map(({ id: refId, role }) => ({ id: refId, role: role.trim() })),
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

  async function copyPrompt() {
    if (!value) return
    const ok = await copyText(value)
    if (ok) {
      setError(null)
      setNotice('Промпт скопирован.')
      setCopied(true)
      clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(false), 2000)
    } else {
      setError({ scope: active, message: 'Не удалось скопировать промпт в буфер обмена.' })
    }
  }

  async function translate() {
    if (lock.current) return
    const target = lang === 'en' ? 'ru' : 'en'
    if (Object.hasOwn(edit, promptKey[target])) {
      const accepted = await askConfirmation({
        title: 'Заменить несохранённый текст?',
        message: 'Заменить несохранённый текст на другом языке переводом?',
        action: 'Заменить',
      })
      if (!accepted) return
    }
    if (result.translationStale && result.sourceLang && lang !== result.sourceLang && !Object.hasOwn(edit, field)) {
      const accepted = await askConfirmation({
        title: 'Использовать устаревший перевод?',
        message: 'Открыт устаревший перевод. Использовать его как источник и заменить актуальный текст?',
        action: 'Перевести',
      })
      if (!accepted) return
    }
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
    if (Object.hasOwn(edit, promptKey[target])) {
      const accepted = await askConfirmation({
        title: 'Заменить несохранённый текст?',
        message: 'Заменить несохранённый текст переводом?',
        action: 'Заменить',
      })
      if (!accepted) return false
    }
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

  async function rebaseEdits() {
    const accepted = await askConfirmation({
      title: 'Оставить правки черновика?',
      message: 'Применить поля черновика поверх актуальной версии при следующем сохранении?',
      action: 'Оставить правки',
    })
    if (!accepted) return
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
    Object.entries(edits).some(([key, entry]) => entry && belongsTo(key, id))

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
      for (const [key, itemDraft] of Object.entries(drafts)) {
        if (belongsTo(key, id)) {
          for (const item of itemDraft.items) if (item.file) URL.revokeObjectURL(item.url)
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

  const composerCard = (
    <BentoCard as="section" col={result ? 1 : 2} className="studio-input bento-composer min-w-0" aria-label="Сборка промпта">
      <form className="panel composer bento-composer-form" aria-busy={loading} onSubmit={generate}>
        <div className="panel-body">
          <label className="sr-only" htmlFor="brief">Идея для кадра</label>
          <textarea ref={briefInput} id="brief" placeholder="Опишите сцену, свет или настроение…" value={draft.brief}
            disabled={Boolean(job) || loading} maxLength={30_000} onChange={event => changeDraft(composerId, { brief: event.target.value })} />
          <div className="bento-composer-options">
            <div className="bento-option-group">
              <span className="bento-option-label">Формат</span>
              <div className="studio-segments" role="group" aria-label="Формат нового промпта">
                {formatModes.map(mode => (
                  <button key={mode.value} type="button"
                    aria-pressed={preferences.settings.format === mode.value}
                    disabled={preferences.busy || Boolean(job)}
                    onClick={() => void preferences.change('format', mode.value)}>
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="bento-option-group">
              <span className="bento-option-label">Соотношение</span>
              <div className="studio-segments bento-ratio-chips" role="group" aria-label="Соотношение сторон">
                {aspectRatios.map(option => (
                  <button key={option.value || 'auto'} type="button"
                    aria-pressed={(draft.ratio ?? '') === option.value}
                    disabled={Boolean(job) || loading}
                    onClick={() => changeDraft(composerId, { ratio: option.value })}>
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="bento-composer-actions">
            <button className="quiet" type="button" disabled={Boolean(job) || loading}
              onClick={() => pickerInput.current?.click()}>
              <Icon name="add" /> Добавить референсы
            </button>
            <button className="bento-btn-primary primary generate" type="submit" aria-describedby={generateHintId}
              disabled={!authorized || !draft.brief.trim() || Boolean(job) || loading}>
              {failedGeneration[active] ? 'Повторить генерацию' : 'Собрать промпт'} <Icon name="arrow" />
            </button>
          </div>
          <p className="generate-hint" id={generateHintId}>
            {loading ? 'Загружаем чат…' : job ? '' : !health ? 'Проверяем подключение Codex…' :
              !authorized ? 'Для сборки промпта нужен Codex.' : ''}
          </p>
        </div>
      </form>
    </BentoCard>
  )

  const resultCard = (
    <BentoCard as="section" col={result ? 2 : 1} className="studio-output panel result min-w-0"
      aria-labelledby="result-heading" aria-busy={loading}>
      <header className="panel-heading bento-card-header">
        <h2 id="result-heading" className="bento-card-title">Промпт</h2>
        {result && <span className="bento-badge">Промпт {results.indexOf(result) + 1}</span>}
      </header>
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
        </div>
        {dirty && <p className="stale" role="status">Есть несохранённые изменения.</p>}
        {result.translationStale && <p className="stale" role="status">Перевод устарел.</p>}
        <textarea className="prompt-text" aria-label={lang === 'en' ? 'Промпт на английском' : 'Промпт на русском'}
          lang={lang} maxLength={50_000} value={value} disabled={Boolean(job)} onChange={event => changePrompt(event.target.value)} />
        <div className="bento-action-bar result-actions" role="group" aria-label="Действия с промптом">
          <button type="button" disabled={!dirty || Boolean(job)} onClick={save}>Сохранить</button>
          <button className="quiet" type="button" disabled={!value} onClick={copyPrompt}>
            <Icon name="copy" /> <span className="copy-label">{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>
          <button type="button" disabled={!authorized || !value.trim() || Boolean(job)} onClick={translate}>
            {lang === 'en' ? 'Перевести на русский' : 'Перевести на английский'}
          </button>
          <Refinement key={'refinement-' + editId} api={studioFeatures} chatId={active} base={result}
            references={result.references.map(({ id, role }) => ({
              id, role, name: chat.references.find(item => item.id === id)?.name ?? id,
            }))}
            versionLabel={'Промпт ' + (results.indexOf(result) + 1)}
            disabled={!authorized || dirty || Boolean(job)} run={run} onApplied={acceptRefinement} />
          <PackageTransfer key={'package-' + editId} api={studioFeatures} chatId={active} messageId={result.id}
            disabled={Boolean(job)} dirty={dirty} canTranslate={authorized} run={run}
            beforeInspect={saveForTransfer} onTranslate={translateForTransfer} onDownload={downloadPackage} />
        </div>
        {dirty && <p className="generate-hint">Сохраните изменения, чтобы уточнить эту версию.</p>}
        <PromptSources result={result} messages={chat.messages} />
        {result.assumptionsRu?.length > 0 && <details><summary>Что добавила модель</summary><ul>{result.assumptionsRu.map((item, index) =>
          <li key={index}>{item}</li>)}</ul></details>}
      </div> : <EmptyPrompt loading={loading} />}
    </BentoCard>
  )

  return <div className="bento-shell shell">
    <header className="bento-masthead studio-masthead">
      <StudioBrand />
      <Navigation screen={screen} setScreen={setScreen} />
      <div className="connection">
        <div role="status"><span aria-hidden="true" className={'dot' + (authorized ? ' ready' : '')} />{health ? (authorized ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'}</div>
        {health && !authorized && <button className="quiet" type="button" onClick={checkHealth}>Проверить снова</button>}
      </div>
    </header>

    <div className="bento-body">
      {screen === 'settings' && <main className="studio-subpage studio-settings-page">
        <Settings preferences={preferences} health={health} checkHealth={checkHealth} openChats={openChatsFromSettings} />
      </main>}

      <main hidden={screen !== 'editor'} className="studio-main bento-main" data-has-result={Boolean(result)}>
        <header className="workspace-heading">
          <h1 ref={workspaceTitle} tabIndex={-1} title={result ? chat?.title : undefined}>{result ? chat.title : 'Что в кадре?'}</h1>
        </header>
        <div className="feedback" aria-live="polite">{job || (loading ? 'Восстанавливаем историю…' : notice)}</div>
        {visibleError && <div className="error" role="alert">{error.message}{!error.scope && summaries.length === 0 &&
          <button type="button" onClick={() => { void initialize(); void checkHealth() }}>Обновить историю</button>}
          {error.code === 'EDIT_CONFLICT' && <button type="button" disabled={Boolean(job)} onClick={recoverConflict}>Загрузить актуальную версию</button>}
          {error.code === 'REVIEW_CONFLICT' && <>
            <details><summary>Актуальные тексты на сервере</summary><p lang="en">{result.promptEn}</p><p lang="ru">{result.promptRu}</p></details>
            <button type="button" onClick={rebaseEdits}>Оставить правки</button>
            <button type="button" onClick={() => { clearEdits(); setError(null) }}>Сбросить правки</button>
          </>}
        </div>}

        <div className="bento-grid">
          <BentoCard as="aside" col={1} className="bento-sidebar studio-sidebar min-w-0"
            aria-labelledby="chat-history" data-open={sidebarOpen}>
            <div className="bento-card-header bento-sidebar-header">
              <h2 id="chat-history" tabIndex={-1} className="bento-card-title">История чатов</h2>
              <button className="quiet bento-sidebar-toggle" type="button"
                aria-expanded={sidebarOpen} aria-controls={historyPanelId}
                onClick={() => setSidebarOpen(openState => !openState)}>
                {sidebarOpen ? 'Свернуть' : `Открыть (${summaries.length})`}
              </button>
            </div>
            <div id={historyPanelId} className="bento-sidebar-body" hidden={!sidebarOpen}>
              {listError && <p className="error" role="alert">{listError}</p>}
              <ChatList summaries={summaries} active={active} busy={Boolean(job)} loading={loading}
                error={!error?.scope ? error?.message : undefined} retry={initialize} hasDraft={hasDraft}
                open={open} manage={manage} remove={remove} create={create} />
            </div>
          </BentoCard>

          {result ? resultCard : composerCard}
          {result ? composerCard : resultCard}

          <BentoCard as="section" col={4} className="bento-references-card min-w-0" aria-labelledby="references-heading">
            <header className="bento-card-header">
              <h2 id="references-heading" className="bento-card-title">Референсы</h2>
              <span className="bento-badge">{draft.items.length} / {maxFiles}</span>
            </header>
            <div className="composer-references">
              <References key={composerId} items={draft.items} inputRef={pickerInput}
                change={items => changeDraft(composerId, { items })}
                disabled={Boolean(job) || loading}
                reportError={message => setError(message ? { scope: active, message } : null)} />
            </div>
          </BentoCard>

          {chat?.messages.length > 0 && <BentoCard as="section" col={4} className="bento-history-card min-w-0" aria-label="История запросов">
            <details className="history">
              <summary>История запросов</summary>
              <ol>{chat.messages.filter(message => message.role === 'user').map(message =>
                <li key={message.id}><time dateTime={message.createdAt}>{date.format(new Date(message.createdAt))}</time><p>{message.text}</p></li>)}</ol>
            </details>
          </BentoCard>}
        </div>
      </main>
    </div>

    {confirmDialog && <Confirmation title={confirmDialog.title} action={confirmDialog.action}
      onCancel={() => settleConfirmation(false)} onConfirm={() => settleConfirmation(true)}>
      {confirmDialog.message}
    </Confirmation>}
  </div>
}
