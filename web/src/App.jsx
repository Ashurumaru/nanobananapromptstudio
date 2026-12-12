'use client'

import { Generation, GenerationTabs, useGenerations } from './Generations'
import { chatSummary } from '../../shared/chat-summary.mjs'
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Confirmation } from './navigation/Navigation'
import { AppSidebar } from './navigation/AppSidebar'
import { Settings, useStudioScreen, useStudioSettings } from './settings/Settings'
import { api, studioFeatures } from './api'
import { Refinement } from './features/Refinement'
import { PackageTransfer } from './features/PackageTransfer'
import { EmptyPrompt, PromptSources, StudioPanel } from './creative/Studio'
import { Icon } from './creative/Icon'
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from './ui/Sidebar'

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

function References({ items, change, disabled, reportError }) {
  const fileInput = useRef(null)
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
      <button className="quiet" ref={picker} type="button" onClick={() => fileInput.current?.click()} disabled={disabled}>
        <Icon name="add" /> Добавить референсы
      </button>
      <span className="upload-hint">{items.length} из {maxFiles} · PNG, JPEG или WebP до 10 МиБ</span>
      <input ref={fileInput} type="file" multiple accept={imageTypes.join(',')} hidden onChange={event => {
        add(event.target.files)
        event.target.value = ''
      }} />
    </div>
    <datalist id={roleList}>{roles.map(role => <option key={role} value={role} />)}</datalist>
    <p className="sr-only" role="status">{orderNotice}</p>
    {items.length > 0 && <ol className="references" ref={cards} aria-label="Референсы" tabIndex={items.length > 2 ? 0 : undefined}>{items.map((item, index) =>
      <li className="reference" key={item.id}>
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

function StudioApp() {
  const { openSidebar } = useSidebar()
  const [screen, setScreen] = useStudioScreen()
  const preferences = useStudioSettings()
  const studio = useGenerations()
  const workspaceTitle = useRef(null)
  const briefInput = useRef(null)
  const focusWorkspace = useRef(false)
  const pendingHistoryFocus = useRef(false)
  const confirmResolver = useRef(null)
  const copyTimer = useRef(null)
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
  const [copied, setCopied] = useState(false)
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
  }, [screen])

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
    openSidebar()
    setScreen('editor')
  }

  function accept(updated) {
    const summary = chatSummary(updated)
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
    studio.select(null)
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
    studio.select(null)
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
        focusWorkspace.current = true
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
    // Pin the edited version even if another window appends a copy before reload.
    if (selections[active] !== result.id) setSelections(previous => ({ ...previous, [active]: result.id }))
    setEdits(previous => {
      const updated = { ...previous[editId]?.values }
      if (text === (result[field] ?? '')) delete updated[field]
      else updated[field] = text
      return { ...previous, [editId]: Object.keys(updated).length ? { revision, values: updated, lang } : undefined }
    })
  }

  function clearEdits() {
    setEdits(previous => ({ ...previous, [editId]: undefined }))
  }

  const [restored, setRestored] = useState(false)
  useLayoutEffect(() => {
    try {
      const journal = JSON.parse(localStorage.getItem('nb-edit-journal') || '{}')
      if (journal.edits) setEdits(journal.edits)
      if (journal.selections) setSelections(journal.selections)
    } catch {}
    setRestored(true)
  }, [])
  useLayoutEffect(() => {
    if (!restored) return
    try { localStorage.setItem('nb-edit-journal', JSON.stringify({ edits, selections })) } catch {}
  }, [restored, edits, selections])

  const blank = Object.values(edit).some(text => !text.trim())
  useEffect(() => {
    if (!dirty || blank || job || error || loading || confirmDialog) return
    const timer = setTimeout(() => {
      void run('Сохраняем промпт…', async () => {
        accept((await api.save(active, result.id, { ...edit, revision, sourceLang: editState.lang ?? lang })).chat)
        clearEdits()
      })
    }, 850)
    return () => clearTimeout(timer)
  }, [editId, editState, job, error, loading, confirmDialog])

  async function switchLanguage(target) {
    if (target === lang) return
    const stale = dirty ? Object.hasOwn(edit, field) && !blank : result.translationStale && (!result.sourceLang || lang === result.sourceLang)
    if (authorized && stale && !Object.hasOwn(edit, promptKey[target])) {
      if (await askConfirmation({title:'Обновить перевод?', message:'Codex заменит текст ' + target.toUpperCase() + '. Отмена откроет прежний текст.',action:'Обновить'})) {
        await translate()
        return
      }
    }
    setLang(target)
  }

  function switchVersion(id) {
    const activate = () => {
      setSelections(previous => ({ ...previous, [active]: id }))
      setError(null)
      setNotice(drafts[composerId] ? 'Черновик оставлен у предыдущей версии промпта.' : '')
    }
    if (!dirty) return activate()
    if (blank) {
      activate()
      setNotice('Пустой текст оставлен в черновике предыдущей версии.')
      return
    }
    if (error?.code === 'REVIEW_CONFLICT') return
    void run('Сохраняем промпт…', async () => {
      accept((await api.save(active, result.id, { ...edit, revision, sourceLang: editState.lang ?? lang })).chat)
      clearEdits()
      activate()
    })
  }

  function branch() {
    void run('Создаём версию…', async () => {
      const created = await api.branch(active,result.id,revision)
      accept(created.chat)
      setSelections(previous=>({...previous,[active]:created.messageId}))
      setNotice('Создана отдельная версия. Исходная сохранена.')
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
    accept((await api.save(active, result.id, { ...edit, revision, sourceLang: editState.lang ?? lang })).chat)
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
      void studio.refresh().catch(()=>{})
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

  async function exportChat(chatSummary) {
    await run('Экспортируем чат…', async () => {
      const loaded = chats[chatSummary.id] ?? (await api.chat(chatSummary.id)).chat
      if (!chats[chatSummary.id]) accept(loaded)
      const blob = new Blob([JSON.stringify(loaded, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `nano-banana-chat-${loaded.id}.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Чат экспортирован.')
    }, chatSummary.id)
  }

  const composerCard = (
    <StudioPanel as="section" col={2} title="Идея для кадра" headingLevel={result ? 'h2' : 'h1'}
      leading={<SidebarTrigger />} aria-label="Сборка промпта">
      <form className="panel composer studio-composer-form" aria-busy={loading} onSubmit={generate}>
        <div className="panel-body">
          <label className="sr-only" htmlFor="brief">Идея для кадра</label>
          <textarea ref={briefInput} id="brief" placeholder="Опишите сцену, свет или настроение…" value={draft.brief}
            disabled={Boolean(job) || loading} maxLength={30_000} onChange={event => changeDraft(composerId, { brief: event.target.value })} />
          <div className="brief-meta">
            <span>{draft.brief.length.toLocaleString('ru-RU')} / 30 000</span>
            {draft.brief && <button className="quiet" type="button" disabled={Boolean(job) || loading}
              onClick={() => changeDraft(composerId, { brief: '' })}>Очистить идею</button>}
          </div>
          <div className="studio-composer-options">
            <div className="studio-option-group">
              <span className="studio-option-label">Формат</span>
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
            <div className="studio-option-group">
              <span className="studio-option-label">Пропорции кадра</span>
              <div className="studio-segments" role="group" aria-label="Соотношение сторон">
                {aspectRatios.map(option => (
                  <button key={option.value || 'auto'} type="button"
                    aria-pressed={(draft.ratio ?? '') === option.value}
                    disabled={Boolean(job) || loading}
                    onClick={() => changeDraft(composerId, { ratio: option.value })}>
                    {option.value && <i aria-hidden="true" style={{ aspectRatio: option.label.replace(':', '/') }} />}
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="studio-composer-actions">
            <button className="studio-btn-primary primary generate" type="submit" aria-describedby={generateHintId}
              disabled={!authorized || !draft.brief.trim() || Boolean(job) || loading}>
              {failedGeneration[active] ? 'Повторить генерацию' : 'Собрать промпт'} <Icon name="arrow" />
            </button>
          </div>
          <p className="generate-hint" id={generateHintId}>
            {loading ? 'Загружаем чат…' : job ? '' : !health ? 'Проверяем подключение Codex…' :
              !authorized ? 'Для сборки промпта нужен Codex.' : ''}
          </p>
          <details className="advanced">
            <summary>Дополнительно <span>{{ brief: 'Кратко', balanced: 'Сбалансированно', detailed: 'Подробно' }[preferences.settings.detail]} · {preferences.settings.language.toUpperCase()}</span></summary>
            {[
              ['detail', 'Детализация', { brief: 'Кратко', balanced: 'Сбалансированно', detailed: 'Подробно' }],
              ['language', 'Язык при открытии', { en: 'EN', ru: 'RU' }],
            ].map(([key, label, options]) => (
              <label key={key}>{label}
                <select value={preferences.settings[key]} disabled={preferences.busy || Boolean(job)}
                  onChange={event => void preferences.change(key, event.target.value)}>
                  {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            ))}
          </details>
          <References key={composerId} items={draft.items}
            change={items => changeDraft(composerId, { items })}
            disabled={Boolean(job) || loading}
            reportError={message => setError(message ? { scope: active, message } : null)} />
        </div>
      </form>
    </StudioPanel>
  )

  const resultCard = (
    <StudioPanel
      as="section"
      col={2}
      title={result ? 'Промпт · ' + chat.title : 'Промпт'}
      headingLevel={result ? 'h1' : 'h2'}
      titleRef={result ? workspaceTitle : undefined}
      titleTabIndex={result ? -1 : undefined}
      titleId="result-heading"
      badge={result ? `v${results.indexOf(result) + 1} · ${results.length} верс.` : undefined}
      className="studio-output panel result"
      aria-labelledby="result-heading"
      aria-busy={loading}
    >
      {result ? <div className="panel-body result-body">
        <div className="result-toolbar">
          <label className="version"><span>Версия</span>
            <select disabled={Boolean(job)||error?.code==='REVIEW_CONFLICT'} value={result.id} onChange={event => switchVersion(event.target.value)}>{results.map((item, index) => <option key={item.id} value={item.id}>v{index + 1}.{item.revision}{item.baseMessageId ? ' ← v' + (results.findIndex(r=>r.id===item.baseMessageId)+1) : ''}{item.branch ? ' · копия' : ''}</option>)}</select>
          </label>
          <div className="languages studio-segments" role="group" aria-label="Язык промпта">
            <button type="button" aria-pressed={lang === 'en'} disabled={Boolean(job)} onClick={() => switchLanguage('en')}>EN</button>
            <button type="button" aria-pressed={lang === 'ru'} disabled={Boolean(job)} onClick={() => switchLanguage('ru')}>RU</button>
          </div>
        </div>
        <div className="version-state"><span role="status">{dirty ? blank ? 'Введите текст для сохранения' : error ? 'Не сохранено' : 'Сохранение…' : 'Сохранено'}</span>
          {dirty && error && !['EDIT_CONFLICT','REVIEW_CONFLICT'].includes(error.code) && <button onClick={()=>setError(null)}>Повторить</button>}
          <button type="button" disabled={dirty||Boolean(job)} title="Продолжить с копии, сохранив оригинал" onClick={branch}>Новая версия из v{results.indexOf(result)+1}</button>
        </div>
        {result.translationStale && <p className="stale" role="status">Перевод устарел.</p>}
        <textarea className="prompt-text" aria-label={lang === 'en' ? 'Промпт на английском' : 'Промпт на русском'}
          lang={lang} maxLength={50_000} value={value} readOnly={Boolean(job)} onChange={event => changePrompt(event.target.value)} />
        <div className="result-actions" role="group" aria-label="Действия с промптом">
          <button type="button" disabled={dirty||Boolean(job)||!value.trim()} onClick={()=>run('Открываем AI Studio…',()=>studio.create({chat:active,message:result.id,revision,lang}))}>AI Studio ↗</button>
          <button className="quiet" type="button" disabled={!value} onClick={copyPrompt}>
            <Icon name="copy" /> <span className="copy-label">{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>

        </div>
        <div className="result-actions secondary-actions">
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
      </div> : <EmptyPrompt loading={loading} busy={Boolean(job)} showArt={preferences.settings.art === 'on'} />}
    </StudioPanel>
  )

  return <>
    <AppSidebar
      screen={screen}
      setScreen={next=>{studio.select(null); setScreen(next)}}
      preferences={preferences}
      health={health}
      checkHealth={checkHealth}
      summaries={summaries}
      active={active}
      busy={Boolean(job)}
      loading={loading}
      error={!error?.scope ? error?.message : undefined}
      listError={listError}
      retry={initialize}
      hasDraft={hasDraft}
      open={open}
      manage={manage}
      remove={remove}
      exportChat={exportChat}
      create={create}
    />

    <SidebarInset>
      <div className="studio-body">
        {screen==='editor' && <GenerationTabs studio={studio} back={()=>studio.select(null)}/>}
        {screen==='editor' && studio.tab && <Generation key={studio.tab.id} studio={studio} duplicate={()=>studio.create({copy:studio.tab.id})}/>}
        {screen === 'settings' && <main className="studio-subpage studio-settings-page">
          <Settings
            preferences={preferences}
            health={health}
            checkHealth={checkHealth}
            openChats={openChatsFromSettings}
            sidebarTrigger={<SidebarTrigger />}
          />
        </main>}

        <main hidden={screen !== 'editor'||Boolean(studio.tab)} className="studio-main" data-has-result={Boolean(result)}>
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

          <div className="studio-grid">
            {composerCard}
            {resultCard}

            {chat?.messages.length > 0 && <StudioPanel as="section" col={4} title="История запросов" className="studio-history-card" aria-label="История запросов">
              <details className="history">
                <summary>Показать историю ({chat.messages.filter(message => message.role === 'user').length})</summary>
                <ol>{chat.messages.filter(message => message.role === 'user').map(message =>
                  <li key={message.id}><time dateTime={message.createdAt}>{date.format(new Date(message.createdAt))}</time><p>{message.text}</p></li>)}</ol>
              </details>
            </StudioPanel>}
          </div>
        </main>
      </div>
    </SidebarInset>

    {confirmDialog && <Confirmation title={confirmDialog.title} action={confirmDialog.action}
      onCancel={() => settleConfirmation(false)} onConfirm={() => settleConfirmation(true)}>
      {confirmDialog.message}
    </Confirmation>}
  </>
}

function useEmbedIntegration() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('embed') !== 'mosaic-nano-banana') return
    const localOrigin = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i
    if (!localOrigin.test(window.location.origin)) return
    const channel = 'mosaic-nano-banana'
    const trusted = origin => origin === window.location.origin || origin === 'http://tauri.localhost' || localOrigin.test(origin)
    const sendReady = () => window.parent?.postMessage({ channel, type: 'studio:ready' }, '*')
    const onMessage = event => {
      if (!trusted(event.origin) || event.data?.channel !== channel || event.data.type !== 'host:theme') return
      const color = event.data.primaryColor
      if (typeof color === 'string' && color.length <= 64 && CSS.supports?.('color', color)) {
        document.documentElement.style.setProperty('--mosaic-accent', color)
      }
      if (event.data.theme === 'ink' || event.data.theme === 'paper') {
        document.documentElement.dataset.mosaicTheme = event.data.theme
      }
    }
    window.addEventListener('message', onMessage)
    window.addEventListener('load', sendReady)
    sendReady()
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('load', sendReady)
    }
  }, [])
}

export function App() {
  useEmbedIntegration()
  return (
    <SidebarProvider defaultOpen={true} width="264px">
      <StudioApp />
    </SidebarProvider>
  )
}
