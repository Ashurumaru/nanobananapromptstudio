'use client'

import React, { useRef, useState } from 'react'
import { ChatList, ChatSearchInput, ConnectionStatus } from './Navigation'
import { StudioBrand } from '../creative/Studio'
import { Icon } from '../creative/Icon'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '../ui/Sidebar'

export function AppSidebar({
  screen,
  setScreen,
  preferences,
  health,
  checkHealth,
  summaries,
  active,
  busy,
  loading,
  error,
  listError,
  retry,
  hasDraft,
  open,
  manage,
  remove,
  exportChat,
  create,
}) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const [query, setQuery] = useState('')
  const searchInputRef = useRef(null)
  const isCollapsed = !isMobile && state === 'collapsed'
  const isDark = preferences.settings.theme === 'dark'

  function switchScreen(nextScreen) {
    setScreen(nextScreen)
    if (isMobile) setOpenMobile(false)
  }

  function handleCreate() {
    create()
    if (isMobile) setOpenMobile(false)
  }

  function toggleTheme() {
    void preferences.change('theme', isDark ? 'reference' : 'dark')
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="nb-sidebar-brand-row">
          <StudioBrand subtitle="Prompt Generator" />
          <SidebarTrigger />
        </div>

        <button
          type="button"
          className="studio-btn studio-btn-primary nb-sidebar-new-btn"
          disabled={busy || loading}
          title="Новый чат"
          aria-label="Новый чат"
          onClick={event => {
            if (event.detail > 0) event.currentTarget.blur()
            handleCreate()
          }}
        >
          <Icon name="add" size={16} />
          <span className="nb-hide-collapsed">Новый чат</span>
        </button>

        <div className="nb-hide-collapsed">
          <ChatSearchInput query={query} setQuery={setQuery} inputRef={searchInputRef} />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {listError && <p className="error nb-hide-collapsed" role="alert">{listError}</p>}
        <ChatList
          summaries={summaries}
          active={active}
          busy={busy}
          loading={loading}
          error={error}
          retry={retry}
          hasDraft={hasDraft}
          open={id => {
            open(id)
            if (isMobile) setOpenMobile(false)
          }}
          manage={manage}
          remove={remove}
          exportChat={exportChat}
          query={query}
          setQuery={setQuery}
          searchInputRef={searchInputRef}
        />
      </SidebarContent>

      <SidebarFooter>
        <nav className="nb-sidebar-nav-grid" aria-label="Разделы студии">
          <button
            type="button"
            className="nb-sidebar-nav-btn"
            data-active={screen === 'editor' ? 'true' : 'false'}
            aria-current={screen === 'editor' ? 'page' : undefined}
            title="Редактор"
            aria-label="Редактор"
            onClick={event => {
              if (event.detail > 0) event.currentTarget.blur()
              switchScreen('editor')
            }}
          >
            <Icon name="edit" size={15} />
            <span className="nb-hide-collapsed">Редактор</span>
          </button>
          <button
            type="button"
            className="nb-sidebar-nav-btn"
            data-active={screen === 'settings' ? 'true' : 'false'}
            aria-current={screen === 'settings' ? 'page' : undefined}
            title="Настройки"
            aria-label="Настройки"
            onClick={event => {
              if (event.detail > 0) event.currentTarget.blur()
              switchScreen('settings')
            }}
          >
            <Icon name="settings" size={15} />
            <span className="nb-hide-collapsed">Настройки</span>
          </button>
        </nav>

        <div className="nb-sidebar-footer-row">
          <button
            type="button"
            className="nb-theme-pill"
            disabled={preferences.busy}
            title={isDark ? 'Переключить на светлую тему Paper' : 'Переключить на тёмную тему Ink'}
            aria-label={isDark ? 'Тема: Ink. Переключить на Paper' : 'Тема: Paper. Переключить на Ink'}
            onClick={event => {
              if (event.detail > 0) event.currentTarget.blur()
              toggleTheme()
            }}
          >
            <Icon name={isDark ? 'moon' : 'sun'} size={15} />
            <span className="nb-hide-collapsed">{isDark ? 'Ink · Тёмная' : 'Paper · Светлая'}</span>
            <span className="studio-chip nb-hide-collapsed">{isDark ? 'Paper' : 'Ink'}</span>
          </button>
        </div>

        <div className="nb-sidebar-status-box">
          <ConnectionStatus health={health} checkHealth={checkHealth} compact={isCollapsed} />
        </div>
      </SidebarFooter>

      {!isMobile && <SidebarRail />}
    </Sidebar>
  )
}
