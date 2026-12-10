/** Line icons, one size and weight. Decorative: the control beside it carries the name. */
const FACE = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9 9.5h.01M15 9.5h.01';

const PATHS = {
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9',
  pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  thumbUp: 'M7 10v11M7 10l4-7a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.4l-1.4 7A2 2 0 0 1 17.6 21H7M3 10h4v11H3Z',
  thumbDown: 'M17 14V3M17 14l-4 7a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2.4l1.4-7A2 2 0 0 1 6.4 3H17M21 14h-4V3h4Z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.6-4.6A8 8 0 1 1 21 12Z',
  chatPlus: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.6-4.6A8 8 0 1 1 21 12ZM13 9v6M10 12h6',
  layers: 'M12 3 3 8l9 5 9-5ZM3 13l9 5 9-5',
  hourglass: 'M6 3h12M6 21h12M7 3c0 6 10 6 10 12v6M17 3c0 6-10 6-10 12v6',
  flag: 'M5 21V4M5 4h13l-3 4 3 4H5',
  target: 'M21 12a9 9 0 1 1-9-9M12 8a4 4 0 1 0 4 4M12 12l8-8M20 4h-4M20 4v4',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  list: 'M4 6h16M4 12h16M4 18h16',
  bell: 'M6 10a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 21h4',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01',
  check: 'm5 12 5 5 9-10',
  cross: 'M6 6l12 12M18 6 6 18',
  question: 'M9 8a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 2.2M12 18h.01',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  chart: 'M4 21V10M10 21V3M16 21v-8M22 21H2',
  compare: 'M12 3v18M4 7h5M4 12h5M4 17h5M15 7h5M15 12h5M15 17h5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  crown: 'M3 18h18M3 7l4 4 5-7 5 7 4-4-2 11H5Z',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  chevron: 'm6 9 6 6 6-6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z',
  shieldCheck: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6ZM9 12l2 2 4-4',
  shieldCross: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6ZM10 10l4 4M14 10l-4 4',
  shieldEven: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6ZM9 10h6M9 14h6',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 20l-4-4 4-4',
  branch: 'M6 4v10a4 4 0 0 0 4 4h8M14 14l4 4-4 4M6 4h.01',
  join: 'M6 3v4a6 6 0 0 0 6 6 6 6 0 0 0 6-6V3M12 13v8',
  split: 'M6 21v-4a6 6 0 0 1 6-6 6 6 0 0 1 6 6v4M12 11V3',
  sparkle: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  history: 'M4 12a8 8 0 1 0 3-6.2L4 8M4 4v4h4M12 8v4l3 2',
  hand: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V11M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6.5a1.5 1.5 0 0 1 3 0V14a6.5 6.5 0 0 1-6.5 6.5c-2 0-3.6-1-4.6-2.7L4 14.5a1.4 1.4 0 0 1 2.3-1.6L8 15',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l5 5',
  pillars: 'M3 21h18M3 9l9-6 9 6ZM6 9v12M12 9v12M18 9v12',
  future: 'M4 20c0-8 6-12 15-12M15 4l4 4-4 4',
  blocked: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8',
  face1: `${FACE}M8 17a4 4 0 0 1 8 0`,
  face2: `${FACE}M9 16.5q3-2 6 0`,
  face3: `${FACE}M9 16h6`,
  face4: `${FACE}M9 15q3 2 6 0`,
  face5: `${FACE}M8 14a4 4 0 0 0 8 0`,
  note: 'M5 3h10l4 4v14H5ZM9 12h6M9 16h6',
  documentPlus: 'M5 3h10l4 4v14H5ZM12 10v6M9 13h6',
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
