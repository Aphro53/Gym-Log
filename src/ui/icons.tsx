import type { ReactNode } from 'react';

function icon(paths: ReactNode, viewBox = '0 0 24 24') {
  return function Icon({ size = 24 }: { size?: number }) {
    return (
      <svg
        className="icon"
        width={size}
        height={size}
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {paths}
      </svg>
    );
  };
}

export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="2.75" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = icon(<path d="M5 12h14" />);
export const UpIcon = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
export const DownIcon = icon(<path d="M12 5v14M6 13l6 6 6-6" />);
export const DropdownIcon = icon(<path d="M7 10l5 5 5-5" strokeWidth="2.25" />);
export const MoreIcon = icon(
  <g fill="currentColor" stroke="none">
    <circle cx="5" cy="12" r="1.9" />
    <circle cx="12" cy="12" r="1.9" />
    <circle cx="19" cy="12" r="1.9" />
  </g>,
);
export const ListIcon = icon(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />);

/* Tab bar */
export const DumbbellIcon = icon(<path d="M2.5 12h2M19.5 12h2M4.5 9v6M19.5 9v6M7.5 6.5v11M16.5 6.5v11M7.5 12h9" />);
export const HistoryIcon = icon(
  <>
    <rect x="4" y="5" width="16" height="15" rx="2.5" />
    <path d="M4 10h16M8.5 3v4M15.5 3v4" />
  </>,
);
export const ProgressIcon = icon(<path d="M4 19h16M5 14.5l4.5-4.5 3.5 3L19 6.5" />);
export const SettingsIcon = icon(
  <>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </>,
);

/* Comparison marks. The shapes differ, so they read without colour. */
export const BetterIcon = icon(<path d="M8 13V3.5M3.5 8L8 3.5 12.5 8" />, '0 0 16 16');
export const WorseIcon = icon(<path d="M8 3v9.5M3.5 8L8 12.5 12.5 8" />, '0 0 16 16');
export const SameIcon = icon(<path d="M3 5.75h10M3 10.25h10" />, '0 0 16 16');
export const MixedIcon = icon(<path d="M4.75 12.5v-9M2 6.25L4.75 3.5 7.5 6.25M11.25 3.5v9M8.5 9.75l2.75 2.75L14 9.75" />, '0 0 16 16');
