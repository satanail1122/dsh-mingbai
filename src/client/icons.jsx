import React from 'react'

const PATHS = {
  book: ['M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z', 'M4 5.5v15', 'M8 7h8', 'M8 11h6'],
  refresh: ['M20 11a8 8 0 0 0-14.9-3', 'M4 4v5h5', 'M4 13a8 8 0 0 0 14.9 3', 'M20 20v-5h-5'],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.35-4.35'],
  chevron: ['m9 18 6-6-6-6'],
  folder: ['M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
  home: ['M3 11 12 3l9 8', 'M5 10v10h14V10', 'M9 20v-6h6v6'],
  map: ['M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z', 'M9 4v14', 'M15 6v14'],
  flow: ['M5 6h5', 'M14 6h5', 'M10 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', 'M18 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', 'M12 6v6', 'M12 12H7v4', 'M12 12h5v4', 'M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', 'M19 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z'],
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  code: ['m8 8-4 4 4 4', 'm16 8 4 4-4 4', 'm13 5-2 14'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  warning: ['M12 3 2.5 20h19z', 'M12 9v5', 'M12 17.5v.2'],
  arrowLeft: ['M19 12H5', 'm11 18-6-6 6-6'],
  arrowRight: ['M5 12h14', 'm13 6 6 6-6 6'],
  layers: ['m12 2 9 5-9 5-9-5z', 'm3 12 9 5 9-5', 'm3 17 9 5 9-5'],
  module: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  terminal: ['M4 5h16v14H4z', 'm7 9 3 3-3 3', 'M13 15h4'],
  repo: ['M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 0-2 2z', 'M5 20V4', 'M9 8h5', 'M9 12h5'],
  check: ['m5 12 4 4L19 6'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 11v6', 'M12 7.5v.2'],
  external: ['M14 4h6v6', 'M20 4 10 14', 'M18 13v6H5V6h6'],
  zoomIn: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.35-4.35', 'M11 8v6', 'M8 11h6'],
  zoomOut: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.35-4.35', 'M8 11h6'],
  fit: ['M8 3H3v5', 'M16 3h5v5', 'M8 21H3v-5', 'M16 21h5v-5'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.1', 'M3.5 12h.1', 'M3.5 18h.1'],
  target: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z', 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  spark: ['m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'm19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z'],
  download: ['M12 3v12', 'm7 11 5 5 5-5', 'M4 20h16'],
  upload: ['M12 16V4', 'm7 8 5-5 5 5', 'M4 20h16'],
}

export function Icon({ name, size = 16, className = '', strokeWidth = 1.8 }) {
  const paths = PATHS[name] || PATHS.file
  return (
    <svg
      className={`dsw-wiki-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d, index) => <path key={index} d={d} />)}
    </svg>
  )
}

export function BookMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="32" height="32" rx="10" fill="var(--dsw-alias-brand-primary)" opacity="0.16" />
      <path d="M11 12.5A2.5 2.5 0 0 1 13.5 10H29v18H13.5a2.5 2.5 0 0 0-2.5 2.5z" stroke="var(--dsw-alias-brand-primary)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M11 12.5v18" stroke="var(--dsw-alias-brand-primary)" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 15h8M16 19h6" stroke="var(--dsw-alias-brand-primary)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function Spinner({ size = 16 }) {
  return (
    <svg className="dsw-wiki-spinner" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" opacity="0.22" strokeWidth="2.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
