import React, { useEffect, useId, useRef, useState } from 'react'
import { api } from '../api'
import { Icon } from '../creative/Icon'
import { StudioDialog } from '../creative/StudioDialog'

const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

function blurOnPointerClick(event) {
  if (event.detail > 0) event.currentTarget.blur()
}

export function Confirmation({
  title,
  children,
  onCancel,
  onConfirm,
  action = 'Подтвердить',
  cancelLabel = 'Отмена',
  variant = 'danger',
  danger,
  returnFocus,
}) {
  const tone = danger === false ? 'primary' : danger === true ? 'danger' : variant
  return (
    <StudioDialog title={title} onCancel={onCancel} returnFocus={returnFocus}>
      <p className="studio-dialog-body">{children}</p>
      <div className="studio-controls studio-dialog-actions">
        <button
          type="button"
          className="studio-btn studio-btn-ghost"
          autoFocus
          onClick={event => {
            blurOnPointerClick(event)
            onCancel()
          }}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`studio-btn ${tone === 'primary' ? 'studio-btn-primary' : 'studio-btn-danger'}`}
          onClick={event => {
            blurOnPointerClick(event)
            onConfirm()
          }}
        >
          {action}
        </button>
      </div>
    </StudioDialog>
  )
}

export function ConnectionStatus({ health, checkHealth, className = '' }) {
  const authorized = health?.ready === true
  const state = health ? (authorized ? 'ready' : 'offline') : 'checking'
  const label = health
    ? (authorized ? 'Codex подключён' : 'Codex недоступен')
    : 'Проверяем Codex…'

  return (
    <div
      className={`studio-connection connection${className ? ` ${className}` : ''}`}
      data-state={state}
    >
      <div className="studio-connection-status" role="status" aria-live="polite">
        <span
          aria-hidden="true"
          className={`studio-status-mark dot${authorized ? ' is-ready ready' : ''}`}
          data-state={state}
        />
        <span>{label}</span>
      </div>
      {health && !authorized && typeof checkHealth === 'function' && (
        <button
          type="button"
          className="studio-btn studio-btn-ghost"
          onClick={event => {
            blurOnPointerClick(event)
            checkHealth()
          }}
        >
          Проверить снова
        </button>
      )}
    </div>
  )
}

const TABS = [
  ['editor', 'Редактор'],
  ['settings', 'Настройки'],
]

export function Navigation({ screen, setScreen, create, busy = false, health, checkHealth, className = '' }) {
  const tabs = (
    <nav
      className={`studio-tabs${className ? ` ${className}` : ''}`}
      aria-label="Разделы студии"
    >
      {TABS.map(([value, label]) => {
        const active = screen === value
        return (
          <button
            key={value}
            type="button"
            className={`studio-tab${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            data-active={active ? 'true' : 'false'}
            onClick={event => {
              blurOnPointerClick(event)
              setScreen(value)
            }}
          >
            {label}
          </button>
        )
      })}
    </nav>
  )

  const hasExtras = typeof create === 'function' || health !== undefined || typeof checkHealth === 'function'
  if (!hasExtras) return tabs

  return (
    <div className="studio-nav-group">
      {tabs}
      {typeof create === 'function' && (
        <button
          type="button"
          className="studio-btn studio-btn-ink"
          disabled={busy}
          onClick={event => {
            blurOnPointerClick(event)
            create()
          }}
        >
          <Icon name="add" size={16} />
          <span>Новый чат</span>
        </button>
      )}
      {(health !== undefined || typeof checkHealth === 'function') && (
        <ConnectionStatus health={health} checkHealth={checkHealth} />
      )}
    </div>
  )
}

export function ChatList({ summaries, active, busy, loading, error, retry, open, manage, remove, hasDraft, create }) {
  const [query, setQuery] = useState('')
  const [archive, setArchive] = useState(false)
  const [search, setSearch] = useState(null)
  const [attempt, recheck] = useState(0)
  const [rename, setRename] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const input = useRef(null)
  const renameHeadingId = useId()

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
  const visible = (query.trim() ? search?.chats ?? [] : summaries)
    .filter(chat => Boolean(chat.archived) === archive)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))

  return (
    <section className="studio-chat-list" aria-label="Управление чатами">
      <div className="chat-filters">
        <button
          className="studio-btn studio-btn-ink studio-new"
          type="button"
          disabled={busy || loading}
          onClick={event => {
            blurOnPointerClick(event)
            create()
          }}
        >
          <Icon name="add" size={16} />
          <span>Новый чат</span>
        </button>
        <label className="chat-search">
          <Icon name="search" size={16} />
          <span className="sr-only">Поиск по чатам</span>
          <input
            ref={input}
            className="studio-input"
            type="search"
            placeholder="Поиск по чатам"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <div className="studio-segments" role="group" aria-label="Состояние чатов">
          <button
            type="button"
            aria-pressed={!archive}
            onClick={event => {
              blurOnPointerClick(event)
              setArchive(false)
            }}
          >
            Активные
          </button>
          <button
            type="button"
            aria-pressed={archive}
            onClick={event => {
              blurOnPointerClick(event)
              setArchive(true)
            }}
          >
            Архив
          </button>
        </div>
      </div>

      <div className="chat-scroll">
        {failure ? (
          <p className="studio-chat-empty" role="alert">
            {failure}{' '}
            <button
              type="button"
              className="studio-btn studio-btn-ghost"
              onClick={event => {
                blurOnPointerClick(event)
                if (query.trim()) recheck(value => value + 1)
                else retry()
              }}
            >
              Повторить
            </button>
          </p>
        ) : searching || loading ? (
          <p className="studio-chat-empty" role="status">{searching ? 'Поиск…' : 'Загрузка чатов…'}</p>
        ) : visible.length === 0 ? (
          <p className="studio-chat-empty">{query.trim() ? 'Совпадений нет.' : archive ? 'Архив пуст.' : 'Сохранённых чатов пока нет.'}</p>
        ) : (
          <ul className="chat-rows">
            {visible.map(chat => {
              const isCurrent = chat.id === active
              const titleText = chat.title || 'Новый чат'
              return (
                <li
                  key={chat.id}
                  data-current={isCurrent}
                  data-archived={archive}
                >
                  <div className="chat-row-content">
                    {rename?.id === chat.id ? (
                      <form
                        className="studio-chat-rename studio-controls"
                        aria-labelledby={renameHeadingId}
                        onSubmit={async event => {
                          event.preventDefault()
                          if (await manage(chat.id, { title: rename.title.trim() })) {
                            setRename(null)
                            input.current?.focus()
                          }
                        }}
                      >
                        <label id={renameHeadingId} className="studio-chat-rename-label">
                          <span>Название</span>
                          <input
                            className="studio-input"
                            autoFocus
                            required
                            maxLength={160}
                            value={rename.title}
                            onChange={event => setRename({ id: chat.id, title: event.target.value })}
                          />
                        </label>
                        <button
                          className="studio-btn studio-btn-primary"
                          type="submit"
                          disabled={busy || !rename.title.trim()}
                        >
                          Сохранить
                        </button>
                        <button
                          className="studio-btn studio-btn-ghost"
                          type="button"
                          onClick={event => {
                            blurOnPointerClick(event)
                            setRename(null)
                            input.current?.focus()
                          }}
                        >
                          Отмена
                        </button>
                      </form>
                    ) : archive ? (
                      <div className="studio-chat-title" title={titleText}>
                        {titleText}
                      </div>
                    ) : (
                      <button
                        className="studio-chat-title quiet"
                        type="button"
                        aria-current={isCurrent ? 'true' : undefined}
                        title={titleText}
                        disabled={busy}
                        onClick={event => {
                          blurOnPointerClick(event)
                          open(chat.id)
                        }}
                      >
                        {titleText}
                      </button>
                    )}

                    <div className="chat-row-meta">
                      <time dateTime={chat.updatedAt}>{date.format(new Date(chat.updatedAt))}</time>
                      {chat.pinned && <span className="studio-chip">Закреплён</span>}
                      {hasDraft(chat.id) && <span className="studio-chip">Черновик</span>}
                    </div>
                  </div>

                  <details
                    className="chat-actions"
                    onToggle={event => {
                      const menu = event.currentTarget
                      if (!menu.open) return
                      const list = menu.closest('.chat-scroll')
                      if (!list) return
                      const overflow = menu.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom
                      if (overflow > 0) list.scrollTop += overflow + 4
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Escape' && event.currentTarget.open) {
                        event.stopPropagation()
                        event.currentTarget.open = false
                        event.currentTarget.querySelector('summary')?.focus()
                      }
                    }}
                  >
                    <summary
                      className="studio-btn studio-btn-ghost"
                      aria-label={`Действия с чатом «${titleText}»`}
                      onClick={blurOnPointerClick}
                    >
                      <Icon name="more" size={16} />
                    </summary>
                    <div
                      className="chat-actions-list"
                      onClick={event => {
                        const button = event.target.closest('button')
                        if (button && button.disabled === false) {
                          const menu = event.currentTarget.parentElement
                          menu.open = false
                          if (!button.hasAttribute('data-rename')) {
                            if (event.detail === 0) menu.querySelector('summary')?.focus()
                          }
                        }
                      }}
                    >
                      {!archive && (
                        <button
                          type="button"
                          className="studio-btn studio-btn-ghost"
                          disabled={busy}
                          onClick={event => {
                            blurOnPointerClick(event)
                            void manage(chat.id, { pinned: !chat.pinned })
                          }}
                        >
                          {chat.pinned ? 'Открепить' : 'Закрепить'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="studio-btn studio-btn-ghost"
                        data-rename
                        disabled={busy}
                        onClick={event => {
                          blurOnPointerClick(event)
                          setRename({ id: chat.id, title: chat.title })
                        }}
                      >
                        Переименовать
                      </button>
                      <button
                        type="button"
                        className="studio-btn studio-btn-ghost"
                        disabled={busy}
                        onClick={async event => {
                          blurOnPointerClick(event)
                          if (await manage(chat.id, { archived: !archive })) input.current?.focus()
                        }}
                      >
                        {archive ? 'Восстановить' : 'В архив'}
                      </button>
                      <button
                        type="button"
                        className="studio-btn studio-btn-danger"
                        disabled={busy}
                        onClick={event => {
                          blurOnPointerClick(event)
                          setDeletion(chat)
                        }}
                      >
                        Удалить
                      </button>
                    </div>
                  </details>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {deletion && (
        <Confirmation
          title="Удалить чат?"
          action="Удалить чат"
          variant="danger"
          onCancel={() => setDeletion(null)}
          onConfirm={async () => {
            const id = deletion.id
            setDeletion(null)
            if (await remove(id)) input.current?.focus()
          }}
        >
          «{deletion.title}» будет удалён вместе с версиями и референсами.
          {hasDraft(deletion.id) && ' Черновик этого чата тоже будет удалён.'}
        </Confirmation>
      )}
    </section>
  )
}
