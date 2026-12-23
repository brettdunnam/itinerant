import React from 'react';
import {
  Bus,
  Car,
  Footprints,
  Home,
  Plane,
  Ticket,
  TrainFront,
  Utensils,
} from 'lucide-react';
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

export function isTravelCategory(category: ItemCategory): boolean {
  return (
    category === 'flight' ||
    category === 'train' ||
    category === 'bus' ||
    category === 'car'
  );
}

/**
 * Unified single-lineweight outline icon system across all 8 itinerary categories.
 * Every icon uses strokeWidth=2 and inherits currentColor cleanly when placed on dark/active surfaces.
 */
export const CategoryGlyph: React.FC<{
  category: ItemCategory;
  size?: number;
}> = ({ category, size = 15 }) => {
  const iconSize = Math.max(size, 14);
  const strokeWidth = 2;

  switch (category) {
    case 'flight':
      return (
        <Plane
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-vermilion)', flexShrink: 0 }}
        />
      );
    case 'train':
      return (
        <TrainFront
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-cobalt)', flexShrink: 0 }}
        />
      );
    case 'bus':
      return (
        <Bus
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-cobalt)', flexShrink: 0 }}
        />
      );
    case 'car':
      return (
        <Car
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-cobalt)', flexShrink: 0 }}
        />
      );
    case 'stay':
      return (
        <Home
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-ochre)', flexShrink: 0 }}
        />
      );
    case 'dining':
      return (
        <Utensils
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }}
        />
      );
    case 'ticket':
      return (
        <Ticket
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--accent-pine)', flexShrink: 0 }}
        />
      );
    case 'activity':
    default:
      return (
        <Footprints
          size={iconSize}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          style={{ color: 'var(--ink-primary)', flexShrink: 0 }}
        />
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
