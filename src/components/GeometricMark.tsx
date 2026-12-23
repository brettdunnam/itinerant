import React, { useId } from 'react';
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
import { getTripAccentSpec, type ItemCategory, type TripAccent } from '../types';

export const BrandMark: React.FC<{ size?: number }> = ({ size = 28 }) => {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#19523D" />
          <stop offset="32%" stopColor="#144533" />
          <stop offset="100%" stopColor="#0B2C20" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${gradId})`} />
      <path
        d="M 204 138 V 104 Q 204 82 226 82 H 286 Q 308 82 308 104 V 138"
        stroke="#FFFFFF"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <line
        x1="184"
        y1="414"
        x2="184"
        y2="434"
        stroke="#FFFFFF"
        strokeWidth="30"
        strokeLinecap="round"
      />
      <line
        x1="328"
        y1="414"
        x2="328"
        y2="434"
        stroke="#FFFFFF"
        strokeWidth="30"
        strokeLinecap="round"
      />
      <rect
        x="132"
        y="138"
        width="248"
        height="272"
        rx="46"
        stroke="#FFFFFF"
        strokeWidth="30"
      />
      <line
        x1="194"
        y1="202"
        x2="194"
        y2="348"
        stroke="#FFFFFF"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <line
        x1="318"
        y1="202"
        x2="318"
        y2="348"
        stroke="#FFFFFF"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <line
        x1="256"
        y1="264"
        x2="256"
        y2="348"
        stroke="#FFD0C7"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <circle cx="256" cy="202" r="21" fill="#FFD0C7" />
    </svg>
  );
};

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
  return getTripAccentSpec(accent).swatch;
}
