import React from 'react'

export function StudioBrand() {
  return <div className="studio-brand">
    <strong>Чёткий кадр</strong>
    <span>Промпты для Nano Banana Pro</span>
  </div>
}

export function EmptyPrompt({ loading }) {
  return <div className="empty-result studio-empty">
    <h3>{loading ? 'Загрузка чата' : 'Здесь появится промпт'}</h3>
    {!loading && <p>Достаточно одной фразы о сцене.</p>}
  </div>
}

export function PromptSources({ result, messages }) {
  if (!result || result.role !== 'assistant') return null

  const index = messages.findIndex(message => message.id === result.id)
  if (index < 0) return null

  const saved = messages[index]
  const request = messages[index - 1]
  const brief = (saved.originalBrief ?? (request?.role === 'user' ? request.text : ''))?.trim()
  const excerpt = brief?.replace(/\s+/g, ' ')
  const characters = Array.from(excerpt ?? '')
  const idea = characters.length > 90 ? characters.slice(0, 89).join('').trimEnd() + '…' : excerpt
  const references = saved.references ?? []

  if (!idea && !references.length) return null

  return <div className="prompt-sources" aria-label="Источники промпта" role="group">
    {idea && <p><strong>Замысел</strong> {idea}</p>}
    {references.length > 0 && <ul aria-label="Референсы этой версии">
      {references.map(({ id, role }, index) => <li key={id}>
        <span aria-label={'Референс ' + (index + 1)} className="prompt-source-number">{index + 1}</span>
        {role?.trim() && <span>{role.trim()}</span>}
      </li>)}
    </ul>}
  </div>
}
