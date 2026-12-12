import React, { useRef, useState } from 'react'
import { Icon } from '../creative/Icon'
import { StudioDialog } from '../creative/StudioDialog'

export function PackageTransfer({ api, chatId, messageId, disabled, dirty, run, canTranslate, beforeInspect, onTranslate, onDownload }) {
  const opener = useRef(null)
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
  return <>
    <button ref={opener} className="quiet" type="button" disabled={blocked} onClick={() => transfer('inspect')}>
      <Icon name="download" />
      <span>{pending ? 'Проверяем пакет…' : dirty ? 'Сохранить и скачать ZIP' : 'Скачать ZIP'}</span>
    </button>
    {inspection && <StudioDialog title="Пакет ZIP" returnFocus={opener} onCancel={() => { if (!pending) setInspection(null) }}>
      {inspection.references.length > 0 && <div className="studio-panel">
        <ol aria-label="Порядок загрузки референсов">
          {inspection.references.map(({ id, name, role }) => <li key={id}>{name} — {role || 'роль не задана'}</li>)}
        </ol>
      </div>}
      {inspection.missing.length > 0 && <p className="error" role="alert">
        Нет исходников: {inspection.missing.map(({ number, name }) => '№' + number + ' «' + name + '»').join(', ')}
      </p>}
      {inspection.translationStale && <p className="stale" role="status">
        {inspection.sourceLang === 'ru' ? 'Английский' : 'Русский'} перевод устарел.
      </p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="studio-controls">
        <button className="quiet" type="button" autoFocus disabled={blocked} onClick={() => setInspection(null)}>Закрыть</button>
        {inspection.translationStale && <>
          <button type="button" disabled={blocked || !canTranslate} onClick={() => transfer('translate')}>Обновить перевод</button>
          <button type="button" className="studio-btn-primary primary" disabled={blocked || inspection.missing.length > 0}
            onClick={() => transfer('confirm')}>Скачать с устаревшим переводом</button>
        </>}
      </div>
    </StudioDialog>}
    {error && !inspection && <StudioDialog title="Пакет ZIP" returnFocus={opener} onCancel={() => { if (!pending) setError('') }}>
      <p className="error" role="alert">{error}</p>
      <div className="studio-controls">
        <button className="quiet" type="button" autoFocus disabled={blocked} onClick={() => setError('')}>Закрыть</button>
        <button className="studio-btn-primary primary" type="button" disabled={blocked} onClick={() => transfer('inspect')}>Повторить</button>
      </div>
    </StudioDialog>}
  </>
}
