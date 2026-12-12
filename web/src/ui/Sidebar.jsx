'use client'

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../creative/Icon'

const SidebarContext = createContext(null)
const MOBILE_QUERY = '(max-width: 1023px)'

export function useSidebar() {
  const ctx = useContext(SidebarContext)
  if (!ctx) throw new Error('useSidebar must be used within SidebarProvider')
  return ctx
}

export function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  width = '304px',
  iconWidth = '68px',
  className = '',
  style,
  children,
}) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const [openMobile, setOpenMobile] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  const open = openProp ?? internalOpen
  const setOpen = useCallback(
    value => {
      const next = typeof value === 'function' ? value(open) : value
      if (onOpenChange) onOpenChange(next)
      else setInternalOpen(next)
    },
    [open, onOpenChange],
  )

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const media = window.matchMedia(MOBILE_QUERY)
    const sync = () => setIsMobile(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!isMobile) setOpenMobile(false)
  }, [isMobile])

  useEffect(() => {
    const onKeyDown = event => {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        if (isMobile) setOpenMobile(prev => !prev)
        else setOpen(prev => !prev)
      } else if (event.key === 'Escape' && isMobile && openMobile) {
        setOpenMobile(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMobile, openMobile, setOpen])

  const toggleSidebar = useCallback(() => {
    if (isMobile) setOpenMobile(prev => !prev)
    else setOpen(prev => !prev)
  }, [isMobile, setOpen])

  const openSidebar = useCallback(() => {
    if (isMobile) setOpenMobile(true)
    else setOpen(true)
  }, [isMobile, setOpen])

  const state = open ? 'expanded' : 'collapsed'

  const value = useMemo(
    () => ({
      state,
      open,
      setOpen,
      isMobile,
      openMobile,
      setOpenMobile,
      toggleSidebar,
      openSidebar,
    }),
    [state, open, setOpen, isMobile, openMobile, toggleSidebar, openSidebar],
  )

  return (
    <SidebarContext.Provider value={value}>
      <div
        className={['nb-sidebar-layout nb-sidebar-wrapper', className].filter(Boolean).join(' ')}
        data-state={state}
        data-mobile={isMobile ? 'true' : 'false'}
        style={{
          '--sidebar-width': width,
          '--sidebar-width-icon': iconWidth,
          ...style,
        }}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

export function Sidebar({ collapsible = 'icon', className = '', children, ...props }) {
  const { isMobile, openMobile, setOpenMobile, state } = useSidebar()
  const drawer = useRef(null)
  const returnFocus = useRef(null)

  useLayoutEffect(() => {
    if (isMobile && openMobile) {
      returnFocus.current = document.activeElement
      drawer.current?.querySelector('.nb-sidebar-trigger')?.focus()
    } else if (returnFocus.current) {
      const opener = returnFocus.current
      returnFocus.current = null
      if (opener !== document.body && opener.isConnected && opener.getClientRects().length) opener.focus()
      else document.querySelector('main:not([hidden]) .nb-sidebar-trigger')?.focus()
    }
  }, [isMobile, openMobile])

  if (isMobile) {
    if (!openMobile) return null
    return (
      <>
        <div
          className="nb-sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setOpenMobile(false)}
        />
        <aside
          ref={drawer}
          className={['nb-sidebar-drawer', className].filter(Boolean).join(' ')}
          role="dialog"
          aria-modal="true"
          aria-label="Навигация и чаты"
          data-mobile="true"
          {...props}
        >
          {children}
        </aside>
      </>
    )
  }

  return (
    <>
      <div className="nb-sidebar-gap" aria-hidden="true" />
      <aside
        className={['nb-sidebar nb-sidebar-desktop', className].filter(Boolean).join(' ')}
        data-state={state}
        data-collapsible={state === 'collapsed' ? collapsible : ''}
        aria-label="Боковая панель"
        {...props}
      >
        {children}
      </aside>
    </>
  )
}

export function SidebarInset({ className = '', children, ...props }) {
  const { isMobile, openMobile } = useSidebar()
  return (
    <div inert={isMobile && openMobile} className={['nb-sidebar-inset', className].filter(Boolean).join(' ')} {...props}>
      <div className="nb-bg-grid" aria-hidden="true" />
      {children}
    </div>
  )
}

export function SidebarHeader({ className = '', children, ...props }) {
  return (
    <div className={['nb-sidebar-header', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  )
}

export function SidebarContent({ className = '', children, ...props }) {
  return (
    <div className={['nb-sidebar-content', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  )
}

export function SidebarFooter({ className = '', children, ...props }) {
  return (
    <div className={['nb-sidebar-footer', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  )
}

export function SidebarGroup({ className = '', children, ...props }) {
  return (
    <section className={['nb-sidebar-group', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </section>
  )
}

export function SidebarGroupLabel({ className = '', children, ...props }) {
  return (
    <div className={['nb-sidebar-group-label', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  )
}

export function SidebarGroupContent({ className = '', children, ...props }) {
  return (
    <div className={className} {...props}>
      {children}
    </div>
  )
}

export function SidebarMenu({ className = '', children, ...props }) {
  return (
    <ul className={['nb-sidebar-menu', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </ul>
  )
}

export function SidebarMenuItem({ className = '', children, ...props }) {
  return (
    <li className={['nb-sidebar-menu-item', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </li>
  )
}

export function SidebarMenuButton({ isActive = false, className = '', children, ...props }) {
  return (
    <button
      type="button"
      data-active={isActive ? 'true' : 'false'}
      className={['nb-sidebar-menu-btn', className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </button>
  )
}

export function SidebarMenuAction({ className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={['nb-chat-more-btn', className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </button>
  )
}

export function SidebarTrigger({ className = '', onClick, label, ...props }) {
  const { toggleSidebar, open, isMobile, openMobile } = useSidebar()
  const expanded = isMobile ? openMobile : open
  const defaultLabel = expanded ? 'Свернуть панель' : 'Открыть панель'

  return (
    <button
      type="button"
      className={['nb-sidebar-trigger', className].filter(Boolean).join(' ')}
      aria-label={label ?? defaultLabel}
      aria-expanded={expanded}
      title={label ?? defaultLabel}
      onClick={event => {
        onClick?.(event)
        toggleSidebar()
      }}
      {...props}
    >
      <Icon name="sidebar" size={16} />
    </button>
  )
}

export function SidebarRail({ className = '', ...props }) {
  const { toggleSidebar, open } = useSidebar()
  return (
    <button
      type="button"
      className={['nb-sidebar-rail', className].filter(Boolean).join(' ')}
      aria-label={open ? 'Свернуть боковую панель' : 'Развернуть боковую панель'}
      title={open ? 'Свернуть боковую панель' : 'Развернуть боковую панель'}
      onClick={event => {
        if (event.detail > 0) event.currentTarget.blur()
        toggleSidebar()
      }}
      {...props}
    />
  )
}
