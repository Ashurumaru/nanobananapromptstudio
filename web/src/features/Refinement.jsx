import React, { useState } from 'react'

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
  return <section>
    <h4>{label}</h4>
    {before === after ? <p>Без изменений</p> : <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <p>До</p>
      <p>{prefix}<del>{removed}</del>{suffix}</p>
      <p>После</p>
      <p>{prefix}<mark>{added}</mark>{suffix}</p>
    </div>}
  </section>
}

export function Refinement({ api, chatId, base, references, versionLabel, disabled, run, onApplied }) {
  const [brief, setBrief] = useState(null)
  const [preview, setPreview] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const close = () => { setBrief(null); setPreview(null); setError('') }

  async function submit(event) {
    event.preventDefault()
    if (disabled || pending) return
    await run('Готовим уточнение…', async () => {
      setPending(true)
      setError('')
      try {
        if (preview) {
          const applied = await api.apply(chatId, base.id, preview.previewId)
          close()
          onApplied(applied)
        } else {
          setPreview(await api.preview(chatId, base.id, brief, base.revision))
        }
      } catch (failure) {
        if (failure.code === 'EDIT_CONFLICT') {
          setPreview(null)
          throw failure
        }
        if (failure.code === 'PREVIEW_EXPIRED') setPreview(null)
        setError(failure.message)
      } finally {
        setPending(false)
      }
    })
  }

  if (brief === null) {
    return <button type="button" disabled={disabled} onClick={() => setBrief('')}>Уточнить эту версию</button>
  }
  return <form onSubmit={submit} aria-label="Уточнение версии">
    <p>Основа — {versionLabel}</p>
    {references.length > 0 && <ol aria-label="Референсы основы">
      {references.map(({ id, name, role }) => <li key={id}>{name} — {role || 'роль не задана'}</li>)}
    </ol>}
    <label>Что изменить
      <textarea value={brief} maxLength={2000} disabled={disabled || pending || Boolean(preview)}
        onChange={event => setBrief(event.target.value)} />
    </label>
    {preview && <>
      <Difference label="Английский" before={preview.before.promptEn} after={preview.promptEn} />
      <Difference label="Русский" before={preview.before.promptRu} after={preview.promptRu} />
    </>}
    {error && <p role="alert">{error}</p>}
    <button type="submit" disabled={disabled || pending || !brief.trim()}>
      {pending ? 'Подождите…' : preview ? 'Применить' : 'Предпросмотр'}
    </button>
    <button type="button" disabled={pending} onClick={close}>Отмена</button>
  </form>
}
