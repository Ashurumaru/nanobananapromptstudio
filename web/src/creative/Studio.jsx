'use client'

import React, { useId } from 'react'

export function StudioPanel({
  as: Component = 'section',
  className = '',
  col = 1,
  row,
  index,
  title,
  titleId,
  titleTabIndex,
  badge,
  actions,
  id,
  style,
  children,
  ...rest
}) {
  const colSpan = Math.min(4, Math.max(1, Number(col) || 1))
  const classes = ['studio-panel', `studio-col-${colSpan}`, className].filter(Boolean).join(' ')
  const mergedStyle = row ? { ...style, gridRow: `span ${row}` } : style
  const hasHeader = Boolean(index || title || badge || actions)

  return (
    <Component id={id} className={classes} style={mergedStyle} {...rest}>
      {hasHeader && (
        <header className="studio-panel-header">
          <div className="studio-panel-heading">
            {index && <span className="studio-index" aria-hidden="true">{index}</span>}
            {title && <h2 id={titleId} tabIndex={titleTabIndex} className="studio-panel-title">{title}</h2>}
          </div>
          {(badge || actions) && (
            <div className="studio-panel-actions">
              {badge && <span className="studio-badge">{badge}</span>}
              {actions}
            </div>
          )}
        </header>
      )}
      {children}
    </Component>
  )
}

export function StudioBrand({ subtitle = 'Prompt Generator' }) {
  return (
    <div className="studio-brand">
      <svg className="studio-brand-mark" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="1.5" y="1.5" width="25" height="25" stroke="currentColor" strokeWidth="2" />
        <path d="M5 23L23 5" stroke="var(--red-600)" strokeWidth="2.5" strokeLinecap="square" />
        <rect x="19" y="19" width="4" height="4" fill="var(--red-600)" />
      </svg>
      <div className="studio-brand-text">
        <strong>Nano Banana</strong>
        {subtitle && <span className="studio-brand-sub">{subtitle}</span>}
      </div>
    </div>
  )
}

export function EmptyPrompt({ loading, showArt = true }) {
  const headingId = useId()
  return (
    <div className="empty-result studio-empty-card" aria-labelledby={headingId}>
      {showArt && (
        <div className="studio-empty-frame" aria-hidden="true">
          <img src="/marble-ridge.webp" alt="" />
          <div className="studio-empty-slash" />
        </div>
      )}
      <div className="studio-empty-copy">
        <span className="studio-badge">Nano Banana Pro</span>
        <p id={headingId}>{loading ? 'Загрузка чата…' : 'Здесь появится промпт после сборки.'}</p>
      </div>
    </div>
  )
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

  return (
    <div className="prompt-sources" aria-label="Источники промпта" role="group">
      {idea && <p><strong>Замысел:</strong> {idea}</p>}
      {references.length > 0 && (
        <ul aria-label="Референсы этой версии">
          {references.map(({ id, role }, idx) => (
            <li key={id} className="studio-chip">
              <span aria-label={'Референс ' + (idx + 1)} className="prompt-source-number">{idx + 1}</span>
              {role?.trim() && <span>{role.trim()}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
