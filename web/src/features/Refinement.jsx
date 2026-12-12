import React, { useRef, useState } from 'react'
import { StudioDialog } from '../creative/StudioDialog'

function changedRange(before, after) {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let end = 0
  while (end < before.length - start && end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]) end++
  return {
    prefix: before.slice(0, start),
    removed: before.slice(start, before.length - end),
    added: after.slice(start, after.length - end),
    suffix: before.slice(before.length - end),
  }
}

function Difference({ label, before, after }) {
  const { prefix, removed, added, suffix } = changedRange(before, after)
  return <section className="studio-panel studio-diff-card">
    <h4>{label}</h4>
    {before === after ? <p className="studio-data-note">Без изменений</p> : <div className="studio-diff-columns">
      <div className="studio-diff-pane">
        <span className="studio-diff-label">До</span>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{prefix}<del>{removed}</del>{suffix}</p>
      </div>
      <div className="studio-diff-pane">
        <span className="studio-diff-label">После</span>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{prefix}<mark>{added}</mark>{suffix}</p>
      </div>
    </div>}
  </section>
}

export function Refinement({ api, chatId, base, references, versionLabel, disabled, run, onApplied }) {
  const opener = useRef(null)
  const [brief, setBrief] = useState(null)
  const [preview, setPreview] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)
  const close = () => { setBrief(null); setPreview(null); setError(''); setExpired(false) }

  async function submit(event) {
    event.preventDefault()
    if (disabled || pending) return
    await run(preview ? 'Применяем уточнение…' : 'Готовим уточнение…', async () => {
      setPending(true)
      setError('')
      try {
        if (preview) {
          const applied = await api.apply(chatId, base.id, preview.previewId)
          close()
          onApplied(applied)
        } else {
          const next = await api.preview(chatId, base.id, brief, base.revision)
          setExpired(false)
          setPreview(next)
        }
      } catch (failure) {
        if (failure.code === 'EDIT_CONFLICT') {
          setPreview(null)
          setExpired(false)
          throw failure
        }
        if (failure.code === 'PREVIEW_EXPIRED') {
          setPreview(null)
          setExpired(true)
          setError(failure.message || 'Срок действия предпросмотра истёк. Запустите уточнение заново.')
        } else {
          setError(failure.message)
        }
      } finally {
        setPending(false)
      }
    })
  }

  return <>
    <button ref={opener} type="button" disabled={disabled} onClick={() => setBrief('')}>Уточнить версию</button>
    {brief !== null && <StudioDialog title="Уточнение версии" returnFocus={opener} onCancel={() => { if (!pending) close() }}>
      <form className="studio-dialog-form" onSubmit={submit}>
        <p>Основа — {versionLabel}</p>
        {references.length > 0 && <ol aria-label="Референсы основы">
          {references.map(({ id, name, role }) => <li key={id}>{name} — {role || 'роль не задана'}</li>)}
        </ol>}
        <label>Что изменить
          <textarea autoFocus value={brief} maxLength={2000} disabled={disabled || pending || Boolean(preview)}
            onChange={event => {
              setBrief(event.target.value)
              if (expired) setExpired(false)
              if (error) setError('')
            }} />
        </label>
        {preview && <div className="studio-diff-grid">
          <Difference label="Английский" before={preview.before.promptEn} after={preview.promptEn} />
          <Difference label="Русский" before={preview.before.promptRu} after={preview.promptRu} />
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="studio-controls">
          <button className="studio-btn-primary primary" type="submit" disabled={disabled || pending || !brief.trim()}>
            {pending ? 'Подождите…' : preview ? 'Применить' : expired ? 'Сформировать заново' : 'Предпросмотр'}
          </button>
          <button className="quiet" type="button" disabled={pending} onClick={close}>Отмена</button>
        </div>
      </form>
    </StudioDialog>}
  </>
}
