import React from 'react';
import type { ItemCategory, TripAccent } from '../types';

export const BrandMark: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    style={{ display: 'block', flexShrink: 0 }}
  >
    <rect width="64" height="64" rx="14" fill="var(--brand-bg)" />
    <circle cx="24" cy="18.5" r="5.75" fill="var(--accent-vermilion)" />
    <rect x="18.5" y="28" width="11" height="23" fill="var(--brand-fg)" />
    <path
      d="M34.5 28C43.25 28 48.5 33.25 48.5 39.5C48.5 45.75 43.25 51 34.5 51V43C38.5 43 40.5 41.5 40.5 39.5C40.5 37.5 38.5 36 34.5 36V28Z"
      fill="var(--brand-fg)"
    />
    <rect x="34.5" y="12.5" width="11" height="11" fill="var(--accent-ochre)" />
  </svg>
);

export const CategoryGlyph: React.FC<{
  category: ItemCategory;
  size?: number;
}> = ({ category, size = 12 }) => {
  switch (category) {
    case 'flight':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <circle cx="6" cy="6" r="5" fill="var(--accent-vermilion)" />
        </svg>
      );
    case 'train':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1" y="2.5" width="10" height="2.75" fill="var(--accent-cobalt)" />
          <rect x="1" y="6.75" width="10" height="2.75" fill="var(--accent-cobalt)" />
        </svg>
      );
    case 'bus':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1" y="3" width="10" height="6" rx="3" fill="var(--accent-cobalt)" />
        </svg>
      );
    case 'stay':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <rect x="1.5" y="1.5" width="9" height="9" fill="var(--accent-ochre)" />
        </svg>
      );
    case 'dining':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1 6A5 5 0 0 1 11 6Z" fill="var(--accent-terracotta)" />
          <rect x="1" y="7.5" width="10" height="2" fill="var(--accent-terracotta)" />
        </svg>
      );
    case 'ticket':
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <polygon points="6,1 11,10.5 1,10.5" fill="var(--accent-pine)" />
        </svg>
      );
    case 'activity':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
          <polygon points="6,1 11,6 6,11 1,6" fill="var(--ink-primary)" />
        </svg>
      );
  }
};

export function getAccentCssVar(accent: TripAccent): string {
  switch (accent) {
    case 'vermilion':
      return 'var(--accent-vermilion)';
    case 'cobalt':
      return 'var(--accent-cobalt)';
    case 'ochre':
      return 'var(--accent-ochre)';
    case 'pine':
      return 'var(--accent-pine)';
    case 'terracotta':
      return 'var(--accent-terracotta)';
  }
}
