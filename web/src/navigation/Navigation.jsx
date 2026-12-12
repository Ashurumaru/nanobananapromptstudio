'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api'
import { Icon } from '../creative/Icon'
import { StudioDialog } from '../creative/StudioDialog'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '../ui/Sidebar'

const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function blurOnPointerClick(event) {
  if (event.detail > 0) event.currentTarget.blur()
}

export function getChatDisplayTitle(chat) {
  const raw = chat?.title?.trim() ?? ''
  if (raw && raw !== 'Новый чат') return raw
  const preview = chat?.preview?.trim() ?? ''
  if (preview) {
    const chars = Array.from(preview)
    return chars.length > 44 ? chars.slice(0, 43).join('').trimEnd() + '…' : preview
  }
  return 'Новый чат'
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

export function ConnectionStatus({ health, checkHealth, compact = false, className = '' }) {
  const authorized = health?.ready === true
  const state = health ? (authorized ? 'ready' : 'offline') : 'checking'
  const label = health
    ? (authorized ? 'Codex подключён' : 'Codex недоступен')
    : 'Проверяем Codex…'

  if (compact) {
    return (
      <div
        className={`studio-connection${className ? ` ${className}` : ''}`}
        data-state={state}
        title={label}
        aria-label={label}
        role="status"
      >
        <span
          aria-hidden="true"
          className={`studio-status-mark dot${authorized ? ' is-ready ready' : ''}`}
          data-state={state}
        />
      </div>
    )
  }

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
          style={{ minHeight: '28px', padding: '2px 8px', fontSize: '0.74rem' }}
          onClick={event => {
            blurOnPointerClick(event)
            checkHealth()
          }}
        >
          Обновить
        </button>
      )}
    </div>
  )
}

const TABS = [
  ['editor', 'Редактор'],
  ['settings', 'Настройки'],
]

export function Navigation({ screen, setScreen, className = '' }) {
  return (
    <nav className={`studio-tabs${className ? ` ${className}` : ''}`} aria-label="Разделы студии">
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
}

export function ChatSearchInput({ query, setQuery, inputRef }) {
  return (
    <label className="chat-search">
      <Icon name="search" size={15} className="chat-search-icon" />
      <span className="sr-only">Поиск по чатам</span>
      <input
        ref={inputRef}
        className="studio-input"
        type="search"
        placeholder="Поиск по чатам…"
        value={query}
        onChange={event => setQuery(event.target.value)}
      />
      {query && (
        <button
          type="button"
          className="chat-search-clear"
          aria-label="Очистить поиск"
          title="Очистить"
          onClick={event => {
            blurOnPointerClick(event)
            setQuery('')
            inputRef?.current?.focus()
          }}
        >
          <Icon name="close" size={13} />
        </button>
      )}
    </label>
  )
}

function ChatActionMenu({ menu, archive, busy, onClose, onPin, onRename, onArchive, onExport, onDelete }) {
  const popoverRef = useRef(null)
  const [coords, setCoords] = useState({ top: -9999, left: -9999 })

  useLayoutEffect(() => {
    const el = popoverRef.current
    if (!el || !menu) return
    const rect = menu.anchorRect
    const box = el.getBoundingClientRect()
    const margin = 8
    const left = Math.min(Math.max(margin, rect.right - box.width), window.innerWidth - box.width - margin)
    const fitsBelow = rect.bottom + 6 + box.height <= window.innerHeight - margin
    const top = fitsBelow ? rect.bottom + 6 : Math.max(margin, rect.top - box.height - 6)
    setCoords({ top, left })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const onPointerDown = event => {
      if (popoverRef.current?.contains(event.target)) return
      if (menu.triggerEl?.contains(event.target)) return
      onClose(false)
    }
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose(true)
      }
    }
    const onViewportChange = () => onClose(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [menu, onClose])

  if (!menu || typeof document === 'undefined') return null
  const { chat } = menu

  return createPortal(
    <div
      ref={popoverRef}
      className="nb-chat-menu-popover"
      role="menu"
      aria-label={`Действия с чатом «${getChatDisplayTitle(chat)}»`}
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
    >
      {!archive && (
        <button
          type="button"
          role="menuitem"
          className="studio-btn studio-btn-ghost"
          disabled={busy}
          onClick={() => {
            onClose(false)
            onPin(chat)
          }}
        >
          <Icon name="pin" size={14} />
          <span>{chat.pinned ? 'Открепить' : 'Закрепить'}</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className="studio-btn studio-btn-ghost"
        disabled={busy}
        onClick={() => {
          onClose(false)
          onRename(chat)
        }}
      >
        <Icon name="edit" size={14} />
        <span>Переименовать</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="studio-btn studio-btn-ghost"
        disabled={busy}
        onClick={() => {
          onClose(false)
          onArchive(chat)
        }}
      >
        <Icon name={archive ? 'unarchive' : 'archive'} size={14} />
        <span>{archive ? 'Из архива' : 'В архив'}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="studio-btn studio-btn-ghost"
        disabled={busy}
        onClick={() => {
          onClose(false)
          onExport(chat)
        }}
      >
        <Icon name="download" size={14} />
        <span>Экспорт</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="studio-btn studio-btn-danger"
        disabled={busy}
        onClick={() => {
          onClose(false)
          onDelete(chat)
        }}
      >
        <Icon name="trash" size={14} />
        <span>Удалить</span>
      </button>
    </div>,
    document.body,
  )
}

export function ChatList({
  summaries,
  active,
  busy,
  loading,
  error,
  retry,
  open,
  manage,
  remove,
  exportChat,
  hasDraft,
  query: externalQuery,
  setQuery: setExternalQuery,
  searchInputRef,
}) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const isCollapsed = !isMobile && state === 'collapsed'
  const [internalQuery, setInternalQuery] = useState('')
  const query = externalQuery !== undefined ? externalQuery : internalQuery
  const setQuery = setExternalQuery ?? setInternalQuery

  const [archive, setArchive] = useState(false)
  const [search, setSearch] = useState(null)
  const [attempt, recheck] = useState(0)
  const [rename, setRename] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [menu, setMenu] = useState(null)
  const fallbackInput = useRef(null)
  const input = searchInputRef ?? fallbackInput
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
  const baseList = query.trim() ? search?.chats ?? [] : summaries
  const activeCount = baseList.filter(chat => !chat.archived).length
  const archivedCount = baseList.filter(chat => Boolean(chat.archived)).length

  const visible = baseList
    .filter(chat => Boolean(chat.archived) === archive)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))

  if (isCollapsed) {
    const compactChats = summaries.filter(c => !c.archived).slice(0, 8)
    return (
      <SidebarGroup aria-label="Чаты">
        <SidebarMenu>
          {compactChats.map(chat => {
            const titleText = getChatDisplayTitle(chat)
            const isCurrent = chat.id === active
            return (
              <SidebarMenuItem key={chat.id}>
                <SidebarMenuButton
                  isActive={isCurrent}
                  className="nb-collapsed-chat-btn"
                  title={titleText}
                  aria-label={`Открыть чат «${titleText}»`}
                  disabled={busy}
                  onClick={event => {
                    blurOnPointerClick(event)
                    open(chat.id)
                  }}
                >
                  <Icon name="chat" size={16} />
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroup>
    )
  }

  return (
    <SidebarGroup id="chat-history" tabIndex={-1} className="studio-chat-list" aria-label="Управление чатами">
      <div className="studio-segments chat-archive-tabs" role="group" aria-label="Состояние чатов">
        <button
          type="button"
          aria-pressed={!archive}
          onClick={event => {
            blurOnPointerClick(event)
            setArchive(false)
          }}
        >
          <span>Активные</span>
          <span className="chat-count-pill">{activeCount}</span>
        </button>
        <button
          type="button"
          aria-pressed={archive}
          onClick={event => {
            blurOnPointerClick(event)
            setArchive(true)
          }}
        >
          <span>Архив</span>
          <span className="chat-count-pill">{archivedCount}</span>
        </button>
      </div>

      <SidebarGroupLabel>
        <span>{archive ? 'Архив чатов' : 'Чаты'}</span>
        <span>{visible.length}</span>
      </SidebarGroupLabel>

      <SidebarGroupContent>
        {failure ? (
          <div className="studio-chat-empty" role="alert">
            <p>{failure}</p>
            <button
              type="button"
              className="studio-btn studio-btn-ghost"
              style={{ marginTop: '8px' }}
              onClick={event => {
                blurOnPointerClick(event)
                if (query.trim()) recheck(value => value + 1)
                else retry()
              }}
            >
              Повторить
            </button>
          </div>
        ) : searching || loading ? (
          <p className="studio-chat-empty" role="status">{searching ? 'Поиск…' : 'Загрузка чатов…'}</p>
        ) : visible.length === 0 ? (
          <p className="studio-chat-empty">{query.trim() ? 'Совпадений нет.' : archive ? 'Архив пуст.' : 'Сохранённых чатов пока нет.'}</p>
        ) : (
          <SidebarMenu>
            {visible.map(chat => {
              const isCurrent = chat.id === active
              const displayTitle = getChatDisplayTitle(chat)
              const hasCustomTitle = chat.title && chat.title !== 'Новый чат'
              const previewText = hasCustomTitle ? chat.preview : ''
              const versionsCount = chat.versionsCount ?? 0
              const isMenuOpen = menu?.chat?.id === chat.id

              return (
                <SidebarMenuItem
                  key={chat.id}
                  className="nb-chat-item"
                  data-current={isCurrent ? 'true' : 'false'}
                  data-archived={archive ? 'true' : 'false'}
                >
                  {rename?.id === chat.id ? (
                    <form
                      className="studio-chat-rename"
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
                        <span>Новое название</span>
                        <input
                          className="studio-input"
                          autoFocus
                          required
                          maxLength={160}
                          value={rename.title}
                          onChange={event => setRename({ id: chat.id, title: event.target.value })}
                        />
                      </label>
                      <div className="studio-chat-rename-actions">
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
                      </div>
                    </form>
                  ) : (
                    <>
                      <button
                        className="nb-chat-open-btn"
                        type="button"
                        aria-current={isCurrent ? 'true' : undefined}
                        title={displayTitle}
                        disabled={busy || archive}
                        onClick={event => {
                          blurOnPointerClick(event)
                          if (archive) return
                          open(chat.id)
                          if (isMobile) setOpenMobile(false)
                        }}
                      >
                        <span className="nb-chat-title-line">
                          {chat.pinned && <Icon name="pin" size={12} style={{ color: 'var(--studio-accent)', flexShrink: 0 }} />}
                          <span className="nb-chat-title-text">{displayTitle}</span>
                        </span>
                        {previewText && <span className="nb-chat-preview">{previewText}</span>}
                        <span className="chat-row-meta">
                          <time dateTime={chat.updatedAt}>{date.format(new Date(chat.updatedAt))}</time>
                          {versionsCount > 0 && <span className="studio-chip">{versionsCount} верс.</span>}
                          {hasDraft(chat.id) && <span className="studio-chip" style={{ borderColor: 'var(--studio-accent-border)', color: 'var(--studio-accent)' }}>Черновик</span>}
                        </span>
                      </button>

                      <SidebarMenuAction
                        aria-label={`Действия с чатом «${displayTitle}»`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        disabled={busy}
                        onClick={event => {
                          blurOnPointerClick(event)
                          const triggerEl = event.currentTarget
                          if (isMenuOpen) {
                            setMenu(null)
                          } else {
                            setMenu({ chat, triggerEl, anchorRect: triggerEl.getBoundingClientRect() })
                          }
                        }}
                      >
                        <Icon name="more" size={15} />
                      </SidebarMenuAction>
                    </>
                  )}
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        )}
      </SidebarGroupContent>

      <ChatActionMenu
        menu={menu}
        archive={archive}
        busy={busy}
        onClose={restoreFocus => {
          const trigger = menu?.triggerEl
          setMenu(null)
          if (restoreFocus && trigger?.isConnected) trigger.focus()
        }}
        onPin={chat => void manage(chat.id, { pinned: !chat.pinned })}
        onRename={chat => setRename({ id: chat.id, title: getChatDisplayTitle(chat) })}
        onArchive={async chat => {
          if (await manage(chat.id, { archived: !archive })) input.current?.focus()
        }}
        onExport={chat => exportChat?.(chat)}
        onDelete={chat => setDeletion(chat)}
      />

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
          «{getChatDisplayTitle(deletion)}» будет удалён вместе с версиями, референсами и результатами AI Studio.
          {hasDraft(deletion.id) && ' Черновик этого чата тоже будет удалён.'}
        </Confirmation>
      )}
    </SidebarGroup>
  )
}
