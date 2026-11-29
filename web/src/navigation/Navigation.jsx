import React, { useEffect, useId, useRef, useState } from 'react'
import { api } from '../api'
import './navigation.css'

const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function Confirmation({ title, children, onCancel, onConfirm, action }) {
  const dialog = useRef(null)
  const heading = useId()
  useEffect(() => {
    const node = dialog.current
    const opener = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [])
  return <dialog ref={dialog} className="studio-confirm" aria-labelledby={heading} onCancel={onCancel}
    onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }}>
    <h2 id={heading}>{title}</h2>
    <p>{children}</p>
    <div className="studio-controls">
      <button type="button" autoFocus onClick={onCancel}>Отмена</button>
      <button type="button" onClick={onConfirm}>{action}</button>
    </div>
  </dialog>
}

export function Navigation({ screen, setScreen, create, busy, children }) {
  const chats = useRef(null)
  const history = useId()
  function closeHistory() {
    setScreen('editor')
    chats.current.focus()
  }
  return <div className="studio-navigation" onKeyDown={event => {
    if (screen === 'chats' && event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      closeHistory()
    }
  }}>
    <nav className="studio-controls" aria-label="Разделы студии">
      <button type="button" aria-current={screen === 'editor' ? 'page' : undefined} onClick={() => setScreen('editor')}>Редактор</button>
      <button type="button" ref={chats} aria-current={screen === 'chats' ? 'page' : undefined}
        aria-controls={history} aria-expanded={screen === 'chats'}
        onClick={() => screen === 'chats' ? closeHistory() : setScreen('chats')}>Чаты</button>
      <button type="button" aria-current={screen === 'settings' ? 'page' : undefined} onClick={() => setScreen('settings')}>Настройки</button>
      <button type="button" disabled={busy} onClick={create}>Новый чат</button>
    </nav>
    <div id={history} hidden={screen !== 'chats'}>
      {screen === 'chats' && children}
    </div>
  </div>
}

export function ChatList({ summaries, active, busy, loading, error, retry, open, manage, remove, hasDraft }) {
  const [query, setQuery] = useState('')
  const [archive, setArchive] = useState(false)
  const [search, setSearch] = useState(null)
  const [attempt, recheck] = useState(0)
  const [rename, setRename] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const input = useRef(null)
  useEffect(() => {
    if (!query.trim()) return
    let current = true
    const timer = setTimeout(() => {
      api.chats(query).then(
        ({ chats }) => { if (current) setSearch({ query, summaries, chats, attempt }) },
        failure => { if (current) setSearch({ query, summaries, error: failure.message, attempt }) },
      )
    }, 180)
    return () => { current = false; clearTimeout(timer) }
  }, [query, summaries, attempt])
  const searching = query.trim() && (search?.query !== query || search.summaries !== summaries || search.attempt !== attempt)
  const failure = query.trim() ? !searching && search?.error : error
  const visible = (query.trim() ? search?.chats ?? [] : summaries).filter(chat => Boolean(chat.archived) === archive)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
  return <section className="studio-chat-list" aria-label="Управление чатами">
    <label>Поиск по чатам
      <input ref={input} type="search" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <label className="studio-archive-toggle">
      <input type="checkbox" checked={archive} onChange={event => setArchive(event.target.checked)} /> Показать архив
    </label>
    {failure ? <p role="alert">{failure} <button type="button" onClick={query.trim() ? () => recheck(value => value + 1) : retry}>Повторить</button></p>
      : searching || loading ? <p role="status">{searching ? 'Поиск…' : 'Загрузка чатов…'}</p>
      : visible.length === 0 ? <p>{query.trim() ? 'Совпадений нет.' : archive ? 'Архив пуст.' : 'Сохранённых чатов пока нет.'}</p>
      : <ul>{visible.map(chat => <li key={chat.id}>
        {rename?.id === chat.id ? <form className="studio-controls" onSubmit={async event => {
          event.preventDefault()
          if (await manage(chat.id, { title: rename.title.trim() })) {
            setRename(null)
            input.current?.focus()
          }
        }}>
          <label>Название<input autoFocus required maxLength={160} value={rename.title}
            onChange={event => setRename({ id: chat.id, title: event.target.value })} /></label>
          <button disabled={busy || !rename.title.trim()}>Сохранить</button>
          <button type="button" onClick={() => { setRename(null); input.current?.focus() }}>Отмена</button>
        </form> : <button className="studio-chat-title" type="button" aria-current={chat.id === active ? 'true' : undefined}
          disabled={busy || archive} onClick={() => open(chat.id)}>{chat.title || 'Новый чат'}</button>}
        <time dateTime={chat.updatedAt}>{date.format(new Date(chat.updatedAt))}</time>
        {hasDraft(chat.id) && <span> · Черновик</span>}
        <div className="studio-controls">
          {!archive && <button type="button" disabled={busy} onClick={() => manage(chat.id, { pinned: !chat.pinned })}>
            {chat.pinned ? 'Открепить' : 'Закрепить'}
          </button>}
          <button type="button" disabled={busy} onClick={() => setRename({ id: chat.id, title: chat.title })}>Переименовать</button>
          <button type="button" disabled={busy} onClick={async () => {
            if (await manage(chat.id, { archived: !archive })) input.current?.focus()
          }}>{archive ? 'Восстановить' : 'В архив'}</button>
          <button type="button" disabled={busy} onClick={() => setDeletion(chat)}>Удалить</button>
        </div>
      </li>)}</ul>}
    {deletion && <Confirmation title="Удалить чат?" action="Удалить чат" onCancel={() => setDeletion(null)} onConfirm={async () => {
      const id = deletion.id
      setDeletion(null)
      if (await remove(id)) input.current?.focus()
    }}>
      «{deletion.title}» будет удалён вместе с версиями и референсами.{hasDraft(deletion.id) && ' Черновик этого чата тоже будет удалён.'}
    </Confirmation>}
  </section>
}
