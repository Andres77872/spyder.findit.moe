const paths = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  external: 'M7 17 17 7M7 7h10v10',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  focus: 'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  orbit: 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3 16C0 11 16 2 20 6c5 4-8 14-15 13M5 15v4h4',
  pause: 'M8 5v14M16 5v14',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M4 10a8 8 0 1 1 1 7m-1-7V4m0 6h6',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m5 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  network: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM12 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 7l6 2m1 3-5 4M7 9l1.5 6',
  list: 'M4 6h1m3 0h12M4 12h1m3 0h12M4 18h1m3 0h12',
  hybrid: 'M9 4v16M4 4h16v16H4zM4 12h5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01',
  restore: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
}

export default function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
