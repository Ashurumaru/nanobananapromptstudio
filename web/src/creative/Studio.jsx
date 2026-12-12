'use client'

import React, { useId } from 'react'

export function StudioPanel({
  as: Component = 'section',
  className = '',
  col = 1,
  row,
  title,
  titleId,
  titleTabIndex,
  headingLevel: Heading = 'h2',
  titleRef,
  leading,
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
  const hasHeader = Boolean(title || badge || actions)

  return (
    <Component id={id} className={classes} style={mergedStyle} {...rest}>
      {hasHeader && (
        <header className="studio-panel-header">
          <div className="studio-panel-heading">
            {leading}
            {title && <Heading ref={titleRef} id={titleId} tabIndex={titleTabIndex} className="studio-panel-title">{title}</Heading>}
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
        <rect x="2" y="2" width="24" height="24" rx="7" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 20L20 8" stroke="var(--clay)" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="19.5" cy="19.5" r="2.5" fill="currentColor" />
      </svg>
      <div className="studio-brand-text">
        <strong>Nano Banana</strong>
        {subtitle && <span className="studio-brand-sub">{subtitle}</span>}
      </div>
    </div>
  )
}

export function EmptyPrompt({ loading, busy, showArt = true }) {
  const headingId = useId()
  return (
    <div className="empty-result studio-empty-card" aria-labelledby={headingId}>
      {showArt && (
        <div className="studio-empty-frame" aria-hidden="true">
          <svg viewBox="0 0 300 170" fill="none">
            <circle cx="180" cy="76" r="59" fill="var(--studio-surface-3)" />
            {Array.from({ length: 19 }, (_, i) => (
              <path key={i} d={`M18 ${68+i*4} C103 ${-32+i*10} 166 ${206-i*4} 282 ${45+i*5}`} stroke="currentColor" strokeWidth="1.6" />
            ))}
            <path d="M8 32V8H32 M268 8H292V32 M8 138V162H32 M268 162H292V138" stroke="currentColor" strokeWidth="2" />
          </svg>
        </div>
      )}
      <div className="studio-empty-copy">
        <p id={headingId}>{loading ? 'Загрузка чата…' : busy ? 'Идёт сборка…' : 'Здесь появится готовый промпт'}</p>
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
