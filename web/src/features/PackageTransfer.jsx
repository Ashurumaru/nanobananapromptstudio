import React, { useState } from 'react'
import { Icon } from '../creative/Icon'
import { StudioDialog } from '../creative/StudioDialog'

export function PackageTransfer({ api, chatId, messageId, disabled, dirty, run, canTranslate, beforeInspect, onTranslate, onDownload }) {
  const [inspection, setInspection] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function transfer(action) {
    if (disabled || pending) return
    await run('Проверяем пакет…', async () => {
      setPending(true)
      setError('')
      try {
        if (action === 'translate') {
          if (!await onTranslate(inspection.sourceLang ?? 'en')) return
        } else await beforeInspect()
        const current = await api.inspect(chatId, messageId)
        setInspection(current)
        const confirmed = action === 'confirm' && current.version === inspection?.version
        if (!current.missing.length && (!current.translationStale || confirmed)) {
          const blob = await api.download(chatId, messageId, current.version, confirmed)
          onDownload(blob)
          setInspection(null)
        }
      } catch (failure) {
        if (failure.code === 'EDIT_CONFLICT') throw failure
        setError(failure.message)
      } finally {
        setPending(false)
      }
    })
  }

  const blocked = disabled || pending
  return <section aria-label="Пакет для переноса">
    <button type="button" disabled={blocked} onClick={() => transfer('inspect')}>
      <Icon name="download" />
      {pending ? 'Проверяем пакет…' : dirty ? 'Сохранить и скачать ZIP' : 'Скачать ZIP'}
    </button>
    {inspection && <StudioDialog title="Пакет ZIP" onCancel={() => { if (!pending) setInspection(null) }}>
      {inspection.references.length > 0 && <ol aria-label="Порядок загрузки референсов">
        {inspection.references.map(({ id, name, role }) => <li key={id}>{name} — {role || 'роль не задана'}</li>)}
      </ol>}
      {inspection.missing.length > 0 && <p role="alert">
        Нет исходников: {inspection.missing.map(({ number, name }) => '№' + number + ' «' + name + '»').join(', ')}
      </p>}
      {inspection.translationStale && <>
        <p role="status">{inspection.sourceLang === 'ru' ? 'Английский' : 'Русский'} перевод устарел.</p>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="studio-controls">
        <button type="button" autoFocus disabled={blocked} onClick={() => setInspection(null)}>Закрыть</button>
        {inspection.translationStale && <>
        <button type="button" disabled={blocked || !canTranslate} onClick={() => transfer('translate')}>Обновить перевод</button>
        <button type="button" className="primary" disabled={blocked || inspection.missing.length > 0}
          onClick={() => transfer('confirm')}>Скачать с устаревшим переводом</button>
        </>}
      </div>
    </StudioDialog>}
    {error && !inspection && <p role="alert">{error}</p>}
  </section>
}
