'use client'

import React, { useEffect, useId, useRef } from 'react'
import { StudioPanel } from './Studio'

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

  const classes = ['studio-dialog', className].filter(Boolean).join(' ')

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
      <StudioPanel as="div" className="studio-dialog-card" title={title} titleId={heading}>
        <div className="studio-dialog-body">{children}</div>
      </StudioPanel>
    </dialog>
  )
}
