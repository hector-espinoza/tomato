import React, { useId } from 'react';

interface TomatoLogoProps {
  size?: number;
  className?: string;
}

/**
 * Heirloom Emblem — shared Tomato brand mark with sculpted twin-lobed silhouette,
 * warm gradient depth, curved gloss highlight, and 5-leaf botanical calyx.
 */
export const TomatoLogo: React.FC<TomatoLogoProps> = ({ size = 28, className }) => {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `tomato-body-${uid}`;
  const leafGradId = `tomato-leaf-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bodyGradId} x1="14" y1="16" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E8583F" />
          <stop offset="52%" stopColor="#C83E2B" />
          <stop offset="100%" stopColor="#9A2416" />
        </linearGradient>
        <linearGradient id={leafGradId} x1="20" y1="8" x2="46" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2D9B6E" />
          <stop offset="100%" stopColor="#176144" />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="57.5" rx="15" ry="2.6" fill="#1F1915" fillOpacity="0.12" />
      <path
        d="M32 20C25.5 17 14.5 18.5 11.5 29C8.2 40.5 15.8 54.5 28.5 55.8C30.2 56 31.3 55.2 32 54.4C32.7 55.2 33.8 56 35.5 55.8C48.2 54.5 55.8 40.5 52.5 29C49.5 18.5 38.5 17 32 20Z"
        fill={`url(#${bodyGradId})`}
      />
      <path
        d="M18.5 28.5C16.2 32.5 16 38.5 18.8 43.2"
        stroke="#FFF6EE"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeOpacity="0.48"
      />
      <circle cx="22.8" cy="24.5" r="2.1" fill="#FFF6EE" fillOpacity="0.58" />
      <path
        d="M32 19.5C29 14.5 23 13 18 15.5C21.5 17.8 25.5 19.5 29.5 20.5C25.8 21.8 23.2 24.4 22.5 27.2C26.5 25.6 29.8 23.2 32 21.2C34.2 23.2 37.5 25.6 41.5 27.2C40.8 24.4 38.2 21.8 34.5 20.5C38.5 19.5 42.5 17.8 46 15.5C41 13 35 14.5 32 19.5Z"
        fill={`url(#${leafGradId})`}
      />
      <path
        d="M32 19.5C32 14.5 33.6 10.5 37 8.5"
        stroke="#1B704E"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );
};
