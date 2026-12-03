import React, { useEffect, useId, useState } from 'react'
import { api } from '../api'
import { Icon } from '../creative/Icon'
import { BentoCard } from '../creative/Studio'
import { Confirmation } from '../navigation/Navigation'

const defaults = { theme: 'reference', art: 'on', language: 'en', format: 'natural', detail: 'balanced' }

const APPEARANCE_STORAGE_KEY = 'studio-bento-appearance'
const SCREEN_STORAGE_KEY = 'studio-screen'
const SCREEN_EVENT = 'studio:screen-change'

const DEFAULT_APPEARANCE = {
  accent: 'red',
  bentoStyle: 'default',
  cardBorder: 'custom',
}

const ACCENTS = [
  { id: 'red', label: 'Красный', hex: '#e63946' },
  { id: 'yellow', label: 'Жёлтый', hex: '#ffeb3b' },
  { id: 'green', label: 'Зелёный', hex: '#66bb6a' },
  { id: 'blue', label: 'Синий', hex: '#2196f3' },
  { id: 'purple', label: 'Фиолетовый', hex: '#9c27b0' },
]

const BENTO_STYLES = [
  { id: 'default', label: 'Базовый' },
  { id: 'glass', label: 'Стекло' },
  { id: 'sharp', label: 'Острый' },
  { id: 'neon', label: 'Неон' },
]

const ALLOWED_ACCENTS = new Set(ACCENTS.map(item => item.id))
const ALLOWED_STYLES = new Set(BENTO_STYLES.map(item => item.id))
const ALLOWED_BORDERS = new Set(['custom', 'plain'])

function sanitizeAppearance(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_APPEARANCE
  return {
    accent: ALLOWED_ACCENTS.has(raw.accent) ? raw.accent : DEFAULT_APPEARANCE.accent,
    bentoStyle: ALLOWED_STYLES.has(raw.bentoStyle) ? raw.bentoStyle : DEFAULT_APPEARANCE.bentoStyle,
    cardBorder: ALLOWED_BORDERS.has(raw.cardBorder) ? raw.cardBorder : DEFAULT_APPEARANCE.cardBorder,
  }
}

function readStoredAppearance() {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY)
    if (!raw) return DEFAULT_APPEARANCE
    return sanitizeAppearance(JSON.parse(raw))
  } catch {
    return DEFAULT_APPEARANCE
  }
}

function writeStoredAppearance(next) {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* optional browser storage */
  }
}

function applyThemeAttributes(settings, appearance) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const studioTheme = settings?.theme ?? defaults.theme
  const studioArt = settings?.art ?? defaults.art
  root.dataset.studioTheme = studioTheme
  root.dataset.studioArt = studioArt
  root.dataset.theme = studioTheme === 'light' ? 'light' : 'dark'
  root.dataset.accent = appearance.accent
  root.dataset.bentoStyle = appearance.bentoStyle
  root.dataset.cardBorder = appearance.cardBorder
}

function blurOnPointerClick(event) {
  if (event.detail > 0) event.currentTarget.blur()
}

export function useStudioSettings() {
  const [data, setData] = useState({ settings: defaults })
  const [appearance, setAppearance] = useState(DEFAULT_APPEARANCE)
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
    setAppearance(readStoredAppearance())
    void execute(api.settings)
  }, [])

  useEffect(() => {
    applyThemeAttributes(data.settings, appearance)
  }, [data.settings.theme, data.settings.art, appearance])

  function changeAppearance(patch) {
    setAppearance(previous => {
      const next = sanitizeAppearance({ ...previous, ...patch })
      writeStoredAppearance(next)
      return next
    })
  }

  async function resetAll() {
    changeAppearance(DEFAULT_APPEARANCE)
    await execute(api.resetSettings)
  }

  return {
    ...data,
    appearance,
    busy,
    error,
    reload: () => execute(api.settings),
    change: (key, value) => execute(() => api.updateSettings({ [key]: value })),
    changeAppearance,
    reset: resetAll,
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

export function Settings({ preferences, health, checkHealth, openChats, onOpenEditor, setScreen }) {
  const [confirm, setConfirm] = useState(false)
  const [fallbackAppearance, setFallbackAppearance] = useState(DEFAULT_APPEARANCE)
  const { settings, busy, error, directory, change, reset, reload } = preferences

  const appearanceId = useId()
  const editorId = useId()
  const dataId = useId()

  useEffect(() => {
    if (!preferences.appearance) {
      setFallbackAppearance(readStoredAppearance())
    }
  }, [preferences.appearance])

  const appearance = preferences.appearance ?? fallbackAppearance

  useEffect(() => {
    if (!preferences.appearance) {
      applyThemeAttributes(settings, fallbackAppearance)
    }
  }, [preferences.appearance, settings, fallbackAppearance])

  function updateAppearance(patch) {
    if (typeof preferences.changeAppearance === 'function') {
      preferences.changeAppearance(patch)
      return
    }
    setFallbackAppearance(previous => {
      const next = sanitizeAppearance({ ...previous, ...patch })
      writeStoredAppearance(next)
      return next
    })
  }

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
        const target = document.getElementById('chat-history') ?? document.querySelector('.bento-chat-list, .studio-chat-list')
        if (!target) return
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        const container = target.closest('.bento-sidebar, .studio-sidebar')
        const alreadyFocusedInSidebar = container ? container.contains(document.activeElement) : document.activeElement === target
        if (!alreadyFocusedInSidebar && typeof target.focus === 'function') {
          target.focus({ preventScroll: true })
        }
      })
    })
  }

  const select = (key, label, options) => (
    <label className="bento-field">
      <span className="bento-field-label">{label}</span>
      <select
        className="bento-select"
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

  const codexReady = health?.ready === true
  const codexState = health ? (codexReady ? 'ready' : 'offline') : 'checking'
  const codexLabel = health ? (codexReady ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'

  return (
    <section className="bento-settings studio-settings" aria-labelledby="studio-settings-title">
      <header className="bento-settings-header">
        <h1 id="studio-settings-title">Настройки</h1>
        {busy && <span className="bento-pill settings-status" role="status">Обновляем настройки…</span>}
      </header>

      {error && (
        <p className="bento-alert" role="alert">
          {error}{' '}
          <button
            type="button"
            className="bento-btn bento-btn-ghost"
            onClick={event => {
              blurOnPointerClick(event)
              reload()
            }}
          >
            Повторить
          </button>
        </p>
      )}

      <div className="bento-settings-grid settings-grid">
        <BentoCard
          as="section"
          className="bento-fieldset"
          aria-labelledby={appearanceId}
          aria-disabled={busy || undefined}
          data-disabled={busy ? 'true' : undefined}
        >
          <header className="bento-card-header">
            <Icon name="palette" size={18} className="bento-card-icon" />
            <h2 id={appearanceId} className="bento-card-title">Внешний вид</h2>
          </header>

          <div className="bento-fieldset-body">
            {select('theme', 'Оформление', {
              reference: 'По референсу (тёмная Bento)',
              dark: 'Тёмная',
              light: 'Светлая',
            })}

            <div className="bento-field">
              <span className="bento-field-label">Акцентный цвет</span>
              <div className="bento-swatches" role="group" aria-label="Акцентный цвет">
                {ACCENTS.map(item => {
                  const active = appearance.accent === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`bento-swatch${active ? ' is-active' : ''}`}
                      data-accent={item.id}
                      aria-label={`Акцент: ${item.label}`}
                      aria-pressed={active}
                      title={item.label}
                      disabled={busy}
                      style={{ '--swatch-color': item.hex, backgroundColor: item.hex }}
                      onClick={event => {
                        blurOnPointerClick(event)
                        updateAppearance({ accent: item.id })
                      }}
                    >
                      <span className="sr-only">{item.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="bento-field">
              <span className="bento-field-label">Стиль Bento</span>
              <div className="bento-style-pills" role="group" aria-label="Стиль Bento">
                {BENTO_STYLES.map(item => {
                  const active = appearance.bentoStyle === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`bento-pill${active ? ' is-active' : ''}`}
                      data-bento-style={item.id}
                      aria-pressed={active}
                      disabled={busy}
                      onClick={event => {
                        blurOnPointerClick(event)
                        updateAppearance({ bentoStyle: item.id })
                      }}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="bento-switches-row">
              <label className="bento-switch">
                <span>Фигурные рамки (9-slice)</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={appearance.cardBorder === 'custom'}
                  disabled={busy}
                  onChange={event => updateAppearance({ cardBorder: event.target.checked ? 'custom' : 'plain' })}
                />
              </label>

              <label className="bento-switch">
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
          </div>
        </BentoCard>

        <BentoCard
          as="section"
          className="bento-fieldset"
          aria-labelledby={editorId}
          aria-disabled={busy || undefined}
          data-disabled={busy ? 'true' : undefined}
        >
          <header className="bento-card-header">
            <Icon name="sparkles" size={18} className="bento-card-icon" />
            <h2 id={editorId} className="bento-card-title">Редактор</h2>
          </header>

          <div className="bento-fieldset-body bento-editor-fields">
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
        </BentoCard>

        <BentoCard as="section" className="bento-fieldset" aria-labelledby={dataId}>
          <header className="bento-card-header">
            <Icon name="layers" size={18} className="bento-card-icon" />
            <h2 id={dataId} className="bento-card-title">Codex и данные</h2>
          </header>

          <div className="bento-fieldset-body bento-data-rows">
            <div className="bento-data-row">
              <div className="bento-data-info">
                <p className="bento-connection-status" role="status">
                  <span
                    aria-hidden="true"
                    className={`bento-dot-pulse dot${codexReady ? ' ready' : ''}`}
                    data-state={codexState}
                  />
                  <span>{codexLabel}</span>
                </p>
                {health && !codexReady && health.message && (
                  <p className="bento-data-note">{health.message}</p>
                )}
              </div>
              <button
                type="button"
                className="bento-btn bento-btn-chrome"
                disabled={!health}
                onClick={event => {
                  blurOnPointerClick(event)
                  checkHealth()
                }}
              >
                Проверить подключение
              </button>
            </div>

            <div className="bento-data-row">
              <div className="bento-data-info">
                <p className="bento-data-storage">
                  <span className="bento-chip">SQLite</span> <span>studio.sqlite</span>
                </p>
                {directory && <code className="bento-data-path">{directory}</code>}
              </div>
              <button
                type="button"
                className="bento-btn bento-btn-chrome bento-btn-primary"
                onClick={handleOpenChats}
              >
                Управлять сохранёнными чатами
              </button>
            </div>
          </div>
        </BentoCard>
      </div>

      <div className="bento-settings-footer">
        <button
          className="bento-btn bento-btn-danger settings-reset"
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
            if (typeof preferences.changeAppearance !== 'function') {
              setFallbackAppearance(DEFAULT_APPEARANCE)
              writeStoredAppearance(DEFAULT_APPEARANCE)
            }
            void reset()
          }}
        >
          Восстановятся исходные значения оформления и редактора. Чаты, версии и референсы сохранятся.
        </Confirmation>
      )}
    </section>
  )
}
