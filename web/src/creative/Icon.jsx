import React from 'react'

const paths = {
  add: 'M8 3.2v9.6M3.2 8h9.6',
  arrow: 'M3.2 8h9.6m-3.8-3.8L12.8 8 9 11.8',
  up: 'M8 12.8V3.2M4.2 7 8 3.2 11.8 7',
  down: 'M8 3.2v9.6m-3.8-3.8L8 12.8l3.8-3.8',
  left: 'M12.8 8H3.2M7 4.2 3.2 8 7 11.8',
  right: 'M3.2 8h9.6m-3.8-3.8L12.8 8 9 11.8',
  close: 'm4.2 4.2 7.6 7.6m0-7.6-7.6 7.6',
  menu: 'M2.5 5h11M2.5 8h11M2.5 11h11',
  sidebar: 'M2.5 3.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9ZM6.2 2.5v11',
  search: 'M11 11l2.8 2.8M11.8 7.2a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 0 1 9.2 0Z',
  copy: 'M5.8 5.5h7.4a.8.8 0 0 1 .8.8v7a.8.8 0 0 1-.8.8H5.8a.8.8 0 0 1-.8-.8v-7a.8.8 0 0 1 .8-.8ZM10.5 5.5V3.3a.8.8 0 0 0-.8-.8H3.3a.8.8 0 0 0-.8.8v7.4a.8.8 0 0 0 .8.8H5',
  download: 'M8 2.5v7.8m-3-2.8 3 3 3-3M3 11.5v1.3a.7.7 0 0 0 .7.7h8.6a.7.7 0 0 0 .7-.7v-1.3',
  sparkles: 'M8 1.5 9.3 5.2 13 6.5 9.3 7.8 8 11.5 6.7 7.8 3 6.5 6.7 5.2Z M12.5 10.5v3m-1.5-1.5h3',
  palette: 'M2.5 3.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9ZM6.2 2.5v11M2.5 8h11',
  layers: 'M8 2.2 2.4 5.2 8 8.2l5.6-3L8 2.2ZM2.4 8.2 8 11.2l5.6-3M2.4 11 8 14l5.6-3',
  pin: 'M5.5 2.5h5l-.8 4.2 2 1.8v1H4.3v-1l2-1.8-.8-4.2ZM8 9.5v4',
  edit: 'M11.3 2.7a1.4 1.4 0 0 1 2 2l-7.1 7.1-2.7.7.7-2.7 7.1-7.1Z',
  trash: 'M3.2 4.5h9.6M6 4.5V3.2a.7.7 0 0 1 .7-.7h2.6a.7.7 0 0 1 .7.7v1.3m1.3 0-.6 8.3a.9.9 0 0 1-.9.8H6.2a.9.9 0 0 1-.9-.8L4.7 4.5',
  archive: 'M2.5 3.2a.7.7 0 0 1 .7-.7h9.6a.7.7 0 0 1 .7.7v2a.7.7 0 0 1-.7.7H3.2a.7.7 0 0 1-.7-.7v-2ZM3.5 6v6.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6M6.5 8.8h3',
  unarchive: 'M2.5 3.2a.7.7 0 0 1 .7-.7h9.6a.7.7 0 0 1 .7.7v2a.7.7 0 0 1-.7.7H3.2a.7.7 0 0 1-.7-.7v-2ZM3.5 6v6.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6M8 11.5V7.8m-1.6 1.5L8 7.6l1.6 1.7',
  sun: 'M8 4.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4ZM8 1.5v1.3m0 10.4v1.3M3.4 3.4l.9.9m7.4 7.4.9.9M1.5 8h1.3m10.4 0h1.3M3.4 12.6l.9-.9m7.4-7.4.9-.9',
  moon: 'M12.8 9.8A5.2 5.2 0 0 1 6.2 3.2a5.3 5.3 0 1 0 6.6 6.6Z',
  settings: 'M8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Zm0-3.6v1.2m0 9.2v1.2M3.9 3.9l.85.85m6.5 6.5.85.85M2.2 8h1.2m9.2 0h1.2M3.9 12.1l.85-.85m6.5-6.5.85-.85',
  chat: 'M3 3.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H6.3L3.5 13.2V10.7H4a1 1 0 0 1-1-1V3.5Z',
  check: 'M3.2 8.4 6.5 11.6 12.8 4.6',
}

export function Icon({ name, size, className = '', style, ...rest }) {
  const classes = ['studio-icon', className].filter(Boolean).join(' ')
  const dim = size !== undefined ? { width: size, height: size, ...style } : style

  return (
    <svg
      className={classes}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={dim}
      {...rest}
    >
      {name === 'more' ? (
        <>
          <circle cx="3.5" cy="8" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="12.5" cy="8" r="1.15" fill="currentColor" stroke="none" />
        </>
      ) : (
        <path d={paths[name]} />
      )}
    </svg>
  )
}
