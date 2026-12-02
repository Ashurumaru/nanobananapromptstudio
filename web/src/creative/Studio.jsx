'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { MIN_CARD_DIMENSION, nineSliceGeometry, nineSliceOutlinePath } from './nineSlice'

export { nineSliceGeometry, nineSliceOutlinePath }

function assignRef(ref, value) {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') ref.current = value
}

export function BentoCard({
  as: Component = 'section',
  className = '',
  span = 1,
  col,
  row,
  title,
  subtitle,
  badge,
  actions,
  id,
  cornerSize = 40,
  thickness = 1,
  border,
  style,
  children,
  ref: externalRef,
  ...rest
}) {
  const localRef = useRef(null)
  const [box, setBox] = useState(null)
  const [docBorder, setDocBorder] = useState('custom')

  useEffect(() => {
    const root = document.documentElement
    const read = () => setDocBorder(root.dataset.cardBorder || 'custom')
    read()
    const mo = new MutationObserver(read)
    mo.observe(root, { attributes: true, attributeFilter: ['data-card-border'] })
    return () => mo.disconnect()
  }, [])

  const mode = border || docBorder
  const customActive = mode !== 'plain'

  useLayoutEffect(() => {
    const node = localRef.current
    if (!node || !customActive) {
      setBox(null)
      return undefined
    }
    const measure = () => {
      const rect = node.getBoundingClientRect()
      const w = Math.round(rect.width * 100) / 100
      const h = Math.round(rect.height * 100) / 100
      setBox(prev => (prev && prev.w === w && prev.h === h ? prev : { w, h }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    return () => ro.disconnect()
  }, [customActive])

  const validBox = customActive && box && box.w >= MIN_CARD_DIMENSION && box.h >= MIN_CARD_DIMENSION
  const clipD = validBox ? nineSliceOutlinePath(box.w, box.h, { cornerSize, inset: 0 }) : ''
  const strokeD = validBox ? nineSliceOutlinePath(box.w, box.h, { cornerSize, inset: thickness / 2 }) : ''
  const colSpan = Math.min(4, Math.max(1, Number(col ?? span) || 1))
  const hasHeader = Boolean(title || subtitle || badge || actions)

  const classes = ['bento-card', `bento-col-${colSpan}`, className].filter(Boolean).join(' ')
  const mergedStyle = {
    ...(row ? { gridRow: `span ${row}` } : null),
    ...(clipD ? { clipPath: `path("${clipD}")` } : null),
    ...style,
  }

  return (
    <Component
      ref={node => {
        localRef.current = node
        assignRef(externalRef, node)
      }}
      id={id}
      className={classes}
      data-border={mode}
      data-ns-active={clipD ? 'true' : 'false'}
      style={mergedStyle}
      {...rest}
    >
      {strokeD && (
        <svg className="ns-clip-layer" viewBox={`0 0 ${box.w} ${box.h}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="ns-clip-outline" d={strokeD} fill="none" strokeWidth={thickness} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {hasHeader && (
        <header className="bento-card-header">
          <div className="bento-card-heading">
            {title && <h2 className="bento-card-title">{title}</h2>}
            {subtitle && <p className="bento-card-meta">{subtitle}</p>}
          </div>
          {(badge || actions) && (
            <div className="bento-card-actions">
              {badge && <span className="bento-badge">{badge}</span>}
              {actions}
            </div>
          )}
        </header>
      )}
      {children}
    </Component>
  )
}

export function StudioBrand({ subtitle }) {
  return (
    <div className="bento-brand studio-brand">
      <svg className="bento-brand-mark" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="14" cy="14" r="5" stroke="var(--primary-500, currentColor)" strokeWidth="1.75" />
        <circle cx="14" cy="14" r="1.75" fill="var(--primary-500, currentColor)" />
      </svg>
      <div className="bento-brand-text">
        <strong>Чёткий кадр</strong>
        {subtitle && <span className="bento-muted">{subtitle}</span>}
      </div>
    </div>
  )
}

export function EmptyPrompt({ loading, showArt = true }) {
  const headingId = useId()
  return (
    <BentoCard as="div" className="empty-result studio-empty bento-empty-card" aria-labelledby={headingId}>
      {showArt && (
        <div className="bento-empty-art" aria-hidden="true">
          <img className="bento-empty-art-img" src="/marble-ridge.webp" alt="" />
          <svg className="bento-reticle" viewBox="0 0 120 120" fill="none" shapeRendering="geometricPrecision">
            <circle cx="60" cy="60" r="44" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1" strokeDasharray="3 4" />
            <circle cx="60" cy="60" r="24" stroke="var(--primary-500, #e63946)" strokeOpacity="0.6" strokeWidth="1.25" />
            <path d="M60 8v16M60 96v16M8 60h16M96 60h16" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.25" strokeLinecap="round" />
            <circle cx="60" cy="60" r="3" fill="var(--primary-500, #e63946)" />
          </svg>
        </div>
      )}
      <div className="bento-empty-copy">
        <span className="bento-pill">Nano Banana Pro</span>
        <p id={headingId}>{loading ? 'Загрузка чата…' : 'Здесь появится промпт после сборки.'}</p>
      </div>
    </BentoCard>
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
    <div className="prompt-sources bento-sources" aria-label="Источники промпта" role="group">
      {idea && <p><strong>Замысел</strong> {idea}</p>}
      {references.length > 0 && (
        <ul aria-label="Референсы этой версии">
          {references.map(({ id, role }, idx) => (
            <li key={id} className="bento-chip">
              <span aria-label={'Референс ' + (idx + 1)} className="prompt-source-number">{idx + 1}</span>
              {role?.trim() && <span>{role.trim()}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
