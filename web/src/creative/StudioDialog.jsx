'use client'

import React, { useEffect, useId, useRef } from 'react'
import { BentoCard } from './Studio'

export function StudioDialog({ title, onCancel, returnFocus, className = '', children }) {
  const dialog = useRef(null)
  const heading = useId()

  useEffect(() => {
    const node = dialog.current
    const opener = returnFocus?.current ?? document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (opener?.isConnected && !opener.disabled) opener.focus()
    }
  }, [])

  const classes = ['bento-dialog', 'studio-dialog', className].filter(Boolean).join(' ')

  return (
    <dialog
      className={classes}
      ref={dialog}
      aria-labelledby={heading}
      onCancel={event => {
        event.preventDefault()
        onCancel()
      }}
    >
      <BentoCard as="div" className="bento-dialog-card">
        <header className="bento-card-header bento-dialog-header">
          <h2 id={heading} className="bento-card-title">{title}</h2>
        </header>
        <div className="bento-dialog-body">{children}</div>
      </BentoCard>
    </dialog>
  )
}
