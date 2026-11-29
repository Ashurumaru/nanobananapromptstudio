import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { Confirmation } from '../navigation/Navigation'

const defaults = { theme: 'reference', art: 'on', language: 'en', format: 'natural', detail: 'balanced' }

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
  useEffect(() => { void execute(api.settings) }, [])
  useEffect(() => {
    document.documentElement.dataset.studioTheme = data.settings.theme
    document.documentElement.dataset.studioArt = data.settings.art
  }, [data.settings.theme, data.settings.art])
  return {
    ...data, busy, error, reload: () => execute(api.settings),
    change: (key, value) => execute(() => api.updateSettings({ [key]: value })),
    reset: () => execute(api.resetSettings),
  }
}

export function useStudioScreen() {
  const [screen, update] = useState('editor')
  useEffect(() => {
    try {
      const value = localStorage.getItem('studio-screen')
      if (value === 'chats' || value === 'settings') update(value)
    } catch { /* optional browser storage */ }
  }, [])
  function setScreen(value) {
    update(value)
    try { localStorage.setItem('studio-screen', value) } catch { /* optional browser storage */ }
  }
  return [screen, setScreen]
}

export function Settings({ preferences, health, checkHealth, openChats }) {
  const [confirm, setConfirm] = useState(false)
  const { settings, busy, error, directory, change, reset, reload } = preferences
  const select = (key, label, options) => <label>{label}
    <select value={settings[key]} onChange={event => change(key, event.target.value)}>
      {Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  </label>
  return <section className="studio-settings" aria-labelledby="studio-settings-title">
    <h1 id="studio-settings-title">Настройки</h1>
    {error && <p role="alert">{error} <button type="button" onClick={reload}>Повторить</button></p>}
    {busy && <p className="settings-status" role="status">Обновляем настройки…</p>}
    <div className="settings-grid">
    <fieldset disabled={busy}>
      <legend>Внешний вид</legend>
      {select('theme', 'Оформление', { reference: 'По референсу', light: 'Светлое', dark: 'Тёмное' })}
      <label className="settings-switch">Иллюстрации <input type="checkbox" role="switch" checked={settings.art === 'on'}
        onChange={event => change('art', event.target.checked ? 'on' : 'off')} /></label>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Редактор</legend>
      {select('language', 'Язык открываемого результата', { en: 'EN', ru: 'RU' })}
      {select('format', 'Формат нового промпта', { natural: 'Связный текст', sections: 'Разделы с заголовками' })}
      {select('detail', 'Детализация нового промпта', { brief: 'Кратко', balanced: 'Сбалансированно', detailed: 'Подробно' })}
    </fieldset>
    <fieldset>
      <legend>Codex и данные</legend>
      <p role="status">{health ? (health.ready ? 'Codex подключён' : 'Codex недоступен') : 'Проверяем Codex…'}</p>
      {health && !health.ready && <p>{health.message}</p>}
      <button type="button" disabled={!health} onClick={checkHealth}>Проверить подключение</button>
      <p>SQLite • studio.sqlite{directory && <><br /><code>{directory}</code></>}</p>
      <button type="button" onClick={openChats}>Управлять сохранёнными чатами</button>
    </fieldset>
    </div>
    <button className="quiet settings-reset" type="button" disabled={busy} onClick={() => setConfirm(true)}>Сбросить настройки</button>
    {confirm && <Confirmation title="Сбросить настройки?" action="Сбросить настройки"
      onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); void reset() }}>
      Восстановятся исходные значения оформления и редактора. Чаты, версии и референсы сохранятся.
    </Confirmation>}
  </section>
}
