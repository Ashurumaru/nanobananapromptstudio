import React from 'react'

const paths = {
  add: 'M8 3v10M3 8h10',
  arrow: 'M3 8h10m-4-4 4 4-4 4',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10m-4-4 4 4 4-4',
  close: 'm4 4 8 8m0-8-8 8',
  menu: 'M2 5h12M2 11h12',
  search: 'M10.8 10.8 14 14M12 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  copy: 'M6 5h8v9H6zM10 5V2H2v9h4',
  more: 'M3 8h.1m4.9 0h.1m4.9 0h.1',
  download: 'M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3',
}

export function Icon({ name }) {
  return <svg className="studio-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}
