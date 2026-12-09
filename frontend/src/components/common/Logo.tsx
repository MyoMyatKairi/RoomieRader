import React from 'react';

/** RoomieRader mark: a house sending out radar waves. Uses the current text color. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12.5 9 7.5l6 5V21H3Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M7.5 21v-4h3v4" />
      <path d="M13 6.5a4.5 4.5 0 0 1 4.500 4.500" />
      <path d="M13 3a8 8 0 0 1 8 8" />
    </svg>
  );
}
