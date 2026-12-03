import React, { useEffect, useId, useState } from 'react'
import { api } from '../api'
import { StudioPanel } from '../creative/Studio'
import { Confirmation } from '../navigation/Navigation'

const defaults = { theme: 'reference', art: 'on', language: 'en', format: 'natural', detail: 'balanced' }

const SCREEN_STORAGE_KEY = 'studio-screen'
const SCREEN_EVENT = 'studio:screen-change'

function applyThemeAttributes(settings) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const studioTheme = settings?.theme ?? defaults.theme
  const studioArt = settings?.art ?? defaults.art
  root.dataset.studioTheme = studioTheme
  root.dataset.studioArt = studioArt
  root.dataset.theme = studioTheme === 'dark' ? 'dark' : 'light'
}

function blurOnPointerClick(event) {
  if (event.detail > 0) event.currentTarget.blur()
}

export function useStudioSettings() {
  const [data, setData] = useState({ settings: defaults })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  async function execute(request) {
    setBusy(true)
    setError('')
    try { setData(await request()) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    void execute(api.settings)
  }, [])

  useEffect(() => {
    applyThemeAttributes(data.settings)
  }, [data.settings.theme, data.settings.art])

  return {
    ...data,
    busy,
    error,
    reload: () => execute(api.settings),
    change: (key, value) => execute(() => api.updateSettings({ [key]: value })),
    reset: () => execute(api.resetSettings),
  }
}

export function useStudioScreen() {
  const [screen, update] = useState('editor')
  useEffect(() => {
    try {
      const value = localStorage.getItem(SCREEN_STORAGE_KEY)
      if (value === 'settings') update(value)
    } catch { /* optional browser storage */ }
    const handleScreenEvent = event => {
      if (event.detail === 'editor' || event.detail === 'settings') {
        update(event.detail)
      }
    }
    window.addEventListener(SCREEN_EVENT, handleScreenEvent)
    return () => window.removeEventListener(SCREEN_EVENT, handleScreenEvent)
  }, [])
  function setScreen(value) {
    update(value)
    try { localStorage.setItem(SCREEN_STORAGE_KEY, value) } catch { /* optional browser storage */ }
  }
  return [screen, setScreen]
}

export function Settings({ preferences, health, checkHealth, openChats, onOpenEditor, setScreen, sidebarTrigger }) {
  const [confirm, setConfirm] = useState(false)
  const { settings, busy, error, directory, change, reset, reload } = preferences

  const appearanceId = useId()
  const editorId = useId()
  const dataId = useId()

  function handleOpenChats(event) {
    blurOnPointerClick(event)
    if (typeof onOpenEditor === 'function') {
      onOpenEditor()
    } else if (typeof setScreen === 'function') {
      setScreen('editor')
    } else {
      try { localStorage.setItem(SCREEN_STORAGE_KEY, 'editor') } catch { /* optional browser storage */ }
      window.dispatchEvent(new CustomEvent(SCREEN_EVENT, { detail: 'editor' }))
    }

    if (typeof openChats === 'function') {
      openChats()
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const target = document.getElementById('chat-history') ?? document.querySelector('.studio-chat-list')
        if (!target) return
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        const container = target.closest('.nb-sidebar, .nb-sidebar-drawer, .studio-sidebar')
        const alreadyFocusedInSidebar = container ? container.contains(document.activeElement) : document.activeElement === target
        if (!alreadyFocusedInSidebar && typeof target.focus === 'function') {
          target.focus({ preventScroll: true })
        }
      })
    })
  }

  const select = (key, label, options) => (
    <label className="studio-field">
      <span className="studio-field-label">{label}</span>
      <select
        className="studio-select"
        value={settings[key]}
        disabled={busy}
        onChange={event => change(key, event.target.value)}
      >
        {Object.entries(options).map(([value, name]) => (
          <option key={value} value={value}>{name}</option>
        ))}
      </select>
    </label>
  )

  const isDark = settings.theme === 'dark'
  const codexReady = health?.ready === true
  const codexState = health ? (codexReady ? 'ready' : 'offline') : 'checking'
  const codexLabel = health ? (codexReady ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'

  return (
    <section className="studio-settings" aria-labelledby="studio-settings-title">
      <header className="studio-settings-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {sidebarTrigger}
          <div>
            <span className="studio-index">STUDIO // PREFERENCES</span>
            <h1 id="studio-settings-title">Настройки</h1>
          </div>
        </div>
        {busy && <span className="studio-badge" role="status">Обновляем настройки…</span>}
      </header>

      {error && (
        <p className="studio-alert" role="alert">
          {error}{' '}
          <button
            type="button"
            className="studio-btn studio-btn-ghost"
            onClick={event => {
              blurOnPointerClick(event)
              reload()
            }}
          >
            Повторить
          </button>
        </p>
      )}

      <div className="settings-grid">
        <StudioPanel
          as="section"
          index="01"
          title="Внешний вид"
          titleId={appearanceId}
          aria-labelledby={appearanceId}
          aria-disabled={busy || undefined}
          data-disabled={busy ? 'true' : undefined}
        >
          <div className="studio-fieldset-body">
            <div className="studio-field">
              <span className="studio-field-label">Тема интерфейса</span>
              <div className="studio-theme-toggle" role="group" aria-label="Тема интерфейса">
                <button
                  type="button"
                  className="studio-theme-card"
                  aria-pressed={!isDark}
                  disabled={busy}
                  onClick={event => {
                    blurOnPointerClick(event)
                    void change('theme', 'reference')
                  }}
                >
                  <span>Paper (Светлая)</span>
                  <span className="studio-theme-swatch" style={{ background: '#f6f5f3' }} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="studio-theme-card"
                  aria-pressed={isDark}
                  disabled={busy}
                  onClick={event => {
                    blurOnPointerClick(event)
                    void change('theme', 'dark')
                  }}
                >
                  <span>Ink (Тёмная)</span>
                  <span className="studio-theme-swatch" style={{ background: '#121110' }} aria-hidden="true" />
                </button>
              </div>
            </div>

            <label className="studio-switch">
              <span>Иллюстрации</span>
              <input
                type="checkbox"
                role="switch"
                checked={settings.art === 'on'}
                disabled={busy}
                onChange={event => change('art', event.target.checked ? 'on' : 'off')}
              />
            </label>
          </div>
        </StudioPanel>

        <StudioPanel
          as="section"
          index="02"
          title="Редактор"
          titleId={editorId}
          aria-labelledby={editorId}
          aria-disabled={busy || undefined}
          data-disabled={busy ? 'true' : undefined}
        >
          <div className="studio-fieldset-body">
            {select('language', 'Язык открываемого результата', { en: 'EN', ru: 'RU' })}
            {select('format', 'Формат нового промпта', {
              natural: 'Связный текст',
              sections: 'Разделы с заголовками',
            })}
            {select('detail', 'Детализация нового промпта', {
              brief: 'Кратко',
              balanced: 'Сбалансированно',
              detailed: 'Подробно',
            })}
          </div>
        </StudioPanel>

        <StudioPanel
          as="section"
          index="03"
          title="Codex и данные"
          titleId={dataId}
          aria-labelledby={dataId}
        >
          <div className="studio-fieldset-body studio-data-rows">
            <div className="studio-data-row">
              <div className="studio-data-info">
                <p className="studio-connection-status" role="status">
                  <span
                    aria-hidden="true"
                    className={`studio-status-mark dot${codexReady ? ' is-ready ready' : ''}`}
                    data-state={codexState}
                  />
                  <span>{codexLabel}</span>
                </p>
                {health && !codexReady && health.message && (
                  <p className="studio-data-note">{health.message}</p>
                )}
              </div>
              <button
                type="button"
                className="studio-btn"
                disabled={!health}
                onClick={event => {
                  blurOnPointerClick(event)
                  checkHealth()
                }}
              >
                Проверить подключение
              </button>
            </div>

            <div className="studio-data-row">
              <div className="studio-data-info">
                <p className="studio-data-storage">
                  <span className="studio-chip">SQLite</span> <span>studio.sqlite</span>
                </p>
                {directory && <code className="studio-data-path">{directory}</code>}
              </div>
              <button
                type="button"
                className="studio-btn studio-btn-ink"
                onClick={handleOpenChats}
              >
                Управлять сохранёнными чатами
              </button>
            </div>
          </div>
        </StudioPanel>
      </div>

      <div className="studio-settings-footer">
        <button
          className="studio-btn studio-btn-danger settings-reset"
          type="button"
          disabled={busy}
          onClick={event => {
            blurOnPointerClick(event)
            setConfirm(true)
          }}
        >
          Сбросить настройки
        </button>
      </div>

      {confirm && (
        <Confirmation
          title="Сбросить настройки?"
          action="Сбросить настройки"
          variant="danger"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false)
            void reset()
          }}
        >
          Восстановятся исходные значения оформления и редактора. Чаты, версии и референсы сохранятся.
        </Confirmation>
      )}
    </section>
  )
}
