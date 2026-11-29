import React, { useEffect, useId, useRef, useState } from 'react'
import { api } from '../api'
import { Icon } from '../creative/Icon'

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
      <button type="button" className="primary" onClick={onConfirm}>{action}</button>
    </div>
  </dialog>
}

export function Navigation({ screen, setScreen }) {
  return <nav className="studio-tabs" aria-label="Разделы студии">
    {[['editor', 'Редактор'], ['settings', 'Настройки']].map(([value, label]) =>
      <button key={value} type="button" className="quiet" aria-current={screen === value ? 'page' : undefined}
        onClick={() => setScreen(value)}>{label}</button>)}
  </nav>
}

export function ChatList({ summaries, active, busy, loading, error, retry, open, manage, remove, hasDraft, create }) {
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
    <div className="chat-filters">
      <button className="studio-new primary" type="button" disabled={busy || loading} onClick={create}>
        <Icon name="add" /> Новый чат
      </button>
      <label className="chat-search"><Icon name="search" /><span className="sr-only">Поиск по чатам</span>
        <input ref={input} type="search" placeholder="Поиск по чатам" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="studio-segments" role="group" aria-label="Состояние чатов">
        <button type="button" aria-pressed={!archive} onClick={() => setArchive(false)}>Активные</button>
        <button type="button" aria-pressed={archive} onClick={() => setArchive(true)}>Архив</button>
      </div>
    </div>
    <div className="chat-scroll">
    {failure ? <p role="alert">{failure} <button type="button" onClick={query.trim() ? () => recheck(value => value + 1) : retry}>Повторить</button></p>
      : searching || loading ? <p role="status">{searching ? 'Поиск…' : 'Загрузка чатов…'}</p>
      : visible.length === 0 ? <p>{query.trim() ? 'Совпадений нет.' : archive ? 'Архив пуст.' : 'Сохранённых чатов пока нет.'}</p>
      : <ul className="chat-rows">{visible.map(chat => <li key={chat.id} data-current={chat.id === active} data-archived={archive}>
        <div className="chat-row-content">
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
        </form> : archive ? <div className="studio-chat-title" title={chat.title}>{chat.title || 'Новый чат'}</div>
          : <button className="studio-chat-title quiet" type="button" aria-current={chat.id === active ? 'true' : undefined}
            title={chat.title} disabled={busy} onClick={() => open(chat.id)}>{chat.title || 'Новый чат'}</button>}
        <div className="chat-row-meta"><time dateTime={chat.updatedAt}>{date.format(new Date(chat.updatedAt))}</time>
          {chat.pinned && <span>Закреплён</span>}{hasDraft(chat.id) && <span>Черновик</span>}</div>
        </div>
        <details className="chat-actions" onToggle={event => {
          const menu = event.currentTarget
          if (!menu.open) return
          const list = menu.closest('.chat-scroll')
          const overflow = menu.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom
          if (overflow > 0) list.scrollTop += overflow + 4
        }} onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.stopPropagation()
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary').focus()
          }
        }}>
        <summary aria-label={`Действия с чатом «${chat.title || 'Новый чат'}»`}><Icon name="more" /></summary>
        <div className="chat-actions-list" onClick={event => {
          if (event.target.closest('button')?.disabled === false) {
            const menu = event.currentTarget.parentElement
            menu.open = false
            if (!event.target.closest('button[data-rename]')) menu.querySelector('summary').focus()
          }
        }}>
          {!archive && <button type="button" disabled={busy} onClick={() => manage(chat.id, { pinned: !chat.pinned })}>
            {chat.pinned ? 'Открепить' : 'Закрепить'}
          </button>}
          <button type="button" data-rename disabled={busy} onClick={() => setRename({ id: chat.id, title: chat.title })}>Переименовать</button>
          <button type="button" disabled={busy} onClick={async () => {
            if (await manage(chat.id, { archived: !archive })) input.current?.focus()
          }}>{archive ? 'Восстановить' : 'В архив'}</button>
          <button type="button" disabled={busy} onClick={() => setDeletion(chat)}>Удалить</button>
        </div></details>
      </li>)}</ul>}
    </div>
    {deletion && <Confirmation title="Удалить чат?" action="Удалить чат" onCancel={() => setDeletion(null)} onConfirm={async () => {
      const id = deletion.id
      setDeletion(null)
      if (await remove(id)) input.current?.focus()
    }}>
      «{deletion.title}» будет удалён вместе с версиями и референсами.{hasDraft(deletion.id) && ' Черновик этого чата тоже будет удалён.'}
    </Confirmation>}
  </section>
}
