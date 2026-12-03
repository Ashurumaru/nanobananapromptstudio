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
  palette: 'M2 2h12v12H2z M6 2v12 M2 8h12',
  layers: 'M8 2 2 5.2 8 8.4l6-3.2L8 2Zm-6 6 6 3.2 6-3.2m-12 3 6 3.2 6-3.2',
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
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      style={dim}
      {...rest}
    >
      {name === 'more' ? (
        <>
          <rect x="2.5" y="7" width="2" height="2" fill="currentColor" stroke="none" />
          <rect x="7" y="7" width="2" height="2" fill="currentColor" stroke="none" />
          <rect x="11.5" y="7" width="2" height="2" fill="currentColor" stroke="none" />
        </>
      ) : (
        <path d={paths[name]} />
      )}
    </svg>
  )
}
