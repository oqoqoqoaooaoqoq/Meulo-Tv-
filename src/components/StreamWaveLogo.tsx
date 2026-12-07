import React from 'react';

export const StreamWaveLogo: React.FC = () => {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="9"
          fill="var(--sw-accent-soft)"
          stroke="var(--sw-accent)"
          strokeWidth="1.75"
        />
        <path
          d="M8.5 19.5C11.5 13 15 13 18 18.5C21 24 24.5 23.5 27.5 16"
          stroke="var(--sw-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M10.5 14C12.8 10.5 15.2 10.5 18 14"
          stroke="var(--sw-accent-text)"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.85"
        />
      </svg>
      <span className="font-display text-lg font-bold tracking-tight text-white">
        MEULO TV
      </span>
    </div>
  );
};
