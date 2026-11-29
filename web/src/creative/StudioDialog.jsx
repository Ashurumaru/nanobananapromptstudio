import React, { useEffect, useId, useRef } from 'react'

export function StudioDialog({ title, onCancel, children }) {
  const dialog = useRef(null)
  const heading = useId()
  useEffect(() => {
    const node = dialog.current
    const opener = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (opener?.isConnected && !opener.disabled) opener.focus()
    }
  }, [])
  return <dialog className="studio-dialog" ref={dialog} aria-labelledby={heading} onCancel={event => {
    event.preventDefault()
    onCancel()
  }}>
    <h2 id={heading}>{title}</h2>
    {children}
  </dialog>
}
