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
      <p className="bento-dialog-body">{children}</p>
      <div className="studio-controls bento-dialog-actions">
        <button
          type="button"
          className="bento-btn bento-btn-ghost"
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
          className={`bento-btn ${tone === 'primary' ? 'bento-btn-primary' : 'bento-btn-danger'}`}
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
      className={`bento-connection connection${className ? ` ${className}` : ''}`}
      data-state={state}
    >
      <div className="bento-connection-status" role="status" aria-live="polite">
        <span
          aria-hidden="true"
          className={`bento-dot-pulse dot${authorized ? ' ready' : ''}`}
          data-state={state}
        />
        <span className="bento-connection-label">{label}</span>
      </div>
      {health && !authorized && typeof checkHealth === 'function' && (
        <button
          type="button"
          className="bento-btn bento-btn-chrome bento-btn-ghost"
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
      className={`bento-tabs studio-tabs${className ? ` ${className}` : ''}`}
      aria-label="Разделы студии"
    >
      {TABS.map(([value, label]) => {
        const active = screen === value
        return (
          <button
            key={value}
            type="button"
            className={`bento-tab${active ? ' is-active' : ''}`}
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
    <div className="bento-nav-group">
      {tabs}
      {typeof create === 'function' && (
        <button
          type="button"
          className="bento-btn bento-btn-chrome bento-btn-primary"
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
    <section className="bento-chat-list studio-chat-list" aria-label="Управление чатами">
      <div className="bento-chat-filters chat-filters">
        <button
          className="bento-btn bento-btn-chrome bento-btn-primary studio-new"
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
        <label className="bento-chat-search chat-search">
          <Icon name="search" size={16} className="bento-search-icon" />
          <span className="sr-only">Поиск по чатам</span>
          <input
            ref={input}
            className="bento-input"
            type="search"
            placeholder="Поиск по чатам"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <div className="bento-tabs bento-segments studio-segments" role="group" aria-label="Состояние чатов">
          <button
            type="button"
            className={`bento-tab${!archive ? ' is-active' : ''}`}
            aria-pressed={!archive}
            data-active={!archive ? 'true' : 'false'}
            onClick={event => {
              blurOnPointerClick(event)
              setArchive(false)
            }}
          >
            Активные
          </button>
          <button
            type="button"
            className={`bento-tab${archive ? ' is-active' : ''}`}
            aria-pressed={archive}
            data-active={archive ? 'true' : 'false'}
            onClick={event => {
              blurOnPointerClick(event)
              setArchive(true)
            }}
          >
            Архив
          </button>
        </div>
      </div>

      <div className="bento-chat-scroll chat-scroll">
        {failure ? (
          <p className="bento-chat-empty" role="alert">
            {failure}{' '}
            <button
              type="button"
              className="bento-btn bento-btn-ghost"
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
          <p className="bento-chat-empty" role="status">{searching ? 'Поиск…' : 'Загрузка чатов…'}</p>
        ) : visible.length === 0 ? (
          <p className="bento-chat-empty">{query.trim() ? 'Совпадений нет.' : archive ? 'Архив пуст.' : 'Сохранённых чатов пока нет.'}</p>
        ) : (
          <ul className="bento-chat-rows chat-rows">
            {visible.map(chat => {
              const isCurrent = chat.id === active
              const titleText = chat.title || 'Новый чат'
              return (
                <li
                  key={chat.id}
                  className={`bento-chat-item${isCurrent ? ' is-current' : ''}${archive ? ' is-archived' : ''}`}
                  data-current={isCurrent}
                  data-archived={archive}
                >
                  <div className="bento-chat-item-body chat-row-content">
                    {rename?.id === chat.id ? (
                      <form
                        className="bento-chat-rename studio-controls"
                        aria-labelledby={renameHeadingId}
                        onSubmit={async event => {
                          event.preventDefault()
                          if (await manage(chat.id, { title: rename.title.trim() })) {
                            setRename(null)
                            input.current?.focus()
                          }
                        }}
                      >
                        <label id={renameHeadingId} className="bento-chat-rename-label">
                          <span>Название</span>
                          <input
                            className="bento-input"
                            autoFocus
                            required
                            maxLength={160}
                            value={rename.title}
                            onChange={event => setRename({ id: chat.id, title: event.target.value })}
                          />
                        </label>
                        <button
                          className="bento-btn bento-btn-primary"
                          type="submit"
                          disabled={busy || !rename.title.trim()}
                        >
                          Сохранить
                        </button>
                        <button
                          className="bento-btn bento-btn-ghost"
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
                      <div className="bento-chat-title studio-chat-title" title={titleText}>
                        {titleText}
                      </div>
                    ) : (
                      <button
                        className="bento-chat-title studio-chat-title quiet"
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

                    <div className="bento-chat-meta chat-row-meta">
                      <time dateTime={chat.updatedAt}>{date.format(new Date(chat.updatedAt))}</time>
                      {chat.pinned && <span className="bento-chip">Закреплён</span>}
                      {hasDraft(chat.id) && <span className="bento-chip">Черновик</span>}
                    </div>
                  </div>

                  <details
                    className="bento-chat-actions chat-actions"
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
                      className="bento-btn bento-btn-ghost"
                      aria-label={`Действия с чатом «${titleText}»`}
                      onClick={blurOnPointerClick}
                    >
                      <Icon name="more" size={16} />
                    </summary>
                    <div
                      className="bento-chat-menu chat-actions-list"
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
                          className="bento-btn bento-btn-ghost"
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
                        className="bento-btn bento-btn-ghost"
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
                        className="bento-btn bento-btn-ghost"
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
                        className="bento-btn bento-btn-danger"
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
