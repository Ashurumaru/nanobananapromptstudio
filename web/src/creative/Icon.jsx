import React from 'react'

const paths = {
  add: 'M8 3v10M3 8h10',
  arrow: 'M3 8h10m-4-4 4 4-4 4',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10m-4-4 4 4 4-4',
  left: 'M13 8H3m4-4-4 4 4 4',
  right: 'M3 8h10m-4-4 4 4-4 4',
  close: 'm4 4 8 8m0-8-8 8',
  menu: 'M2 5h12M2 11h12',
  search: 'M10.8 10.8 14 14M12 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  copy: 'M6 5h8v9H6zM10 5V2H2v9h4',
  download: 'M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3',
  sparkles: 'M8 1.5 9.3 5.2 13 6.5 9.3 7.8 8 11.5 6.7 7.8 3 6.5 6.7 5.2Z M12.5 10.5v3m-1.5-1.5h3',
  palette: 'M8 2a6 6 0 1 0 0 12c.9 0 1.4-.6 1.4-1.3 0-.4-.1-.7-.3-1-.2-.3-.3-.6-.3-1 0-.7.6-1.2 1.3-1.2H11a3 3 0 0 0 3-3A5.5 5.5 0 0 0 8 2Z',
  layers: 'M8 2 2 5.2 8 8.4l6-3.2L8 2Zm-6 6 6 3.2 6-3.2m-12 3 6 3.2 6-3.2',
}

export function Icon({ name, size, className = '', style, ...rest }) {
  const classes = ['bento-icon', 'studio-icon', className].filter(Boolean).join(' ')
  const dim = size !== undefined ? { width: size, height: size, ...style } : style

  return (
    <svg
      className={classes}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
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
