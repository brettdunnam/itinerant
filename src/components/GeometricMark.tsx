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

export const BrandMark: React.FC<{
  size?: number;
  variant?: 'app-icon' | 'glyph';
}> = ({ size = 28, variant = 'app-icon' }) => {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const glowId = `${uid}-glow`;
  const backId = `${uid}-back`;
  const bodyId = `${uid}-body`;
  const rimId = `${uid}-rim`;
  const handleCutId = `${uid}-hcut`;
  const bodyCutId = `${uid}-bcut`;
  const glyphCutId = `${uid}-gcut`;

  if (variant === 'glyph') {
    const height = size;
    const width = Math.round((size * 224) / 386);
    return (
      <svg
        width={width}
        height={height}
        viewBox="144 58 224 386"
        fill="none"
        aria-hidden="true"
        style={{ display: 'block', flexShrink: 0, color: 'var(--ink-primary)' }}
      >
        <defs>
          <mask id={glyphCutId}>
            <rect x="144" y="58" width="224" height="386" fill="white" />
            <path d="M 228 132 V 112 A 28 28 0 0 1 284 112 V 132 Z" fill="black" />
            <rect x="230" y="184" width="52" height="168" rx="26" fill="black" />
          </mask>
        </defs>
        <g mask={`url(#${glyphCutId})`}>
          <rect x="200" y="62" width="112" height="92" rx="34" fill="currentColor" />
          <rect x="148" y="132" width="216" height="272" rx="44" fill="currentColor" />
          <rect x="178" y="386" width="38" height="54" rx="19" fill="currentColor" />
          <rect x="296" y="386" width="38" height="54" rx="19" fill="currentColor" />
        </g>
      </svg>
    );
  }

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
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#236E52" />
          <stop offset="50%" stopColor="#154B37" />
          <stop offset="100%" stopColor="#0B2E21" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="18%" r="72%">
          <stop offset="0%" stopColor="#45B387" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#0B2E21" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={backId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.86" />
          <stop offset="100%" stopColor="#D7EFE4" stopOpacity="0.68" />
        </linearGradient>
        <linearGradient id={bodyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
          <stop offset="65%" stopColor="#F5FBF8" stopOpacity="0.93" />
          <stop offset="100%" stopColor="#DCF0E6" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={rimId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
        </linearGradient>
        <mask id={handleCutId}>
          <rect width="512" height="512" fill="white" />
          <path d="M 228 142 V 116 A 28 28 0 0 1 284 116 V 142 Z" fill="black" />
        </mask>
        <mask id={bodyCutId}>
          <rect width="512" height="512" fill="white" />
          <rect x="230" y="184" width="52" height="168" rx="26" fill="black" />
        </mask>
      </defs>
      <rect width="512" height="512" rx="124" fill={`url(#${bgId})`} />
      <rect width="512" height="512" rx="124" fill={`url(#${glowId})`} />
      <rect
        x="200"
        y="62"
        width="112"
        height="92"
        rx="34"
        fill={`url(#${backId})`}
        mask={`url(#${handleCutId})`}
      />
      <rect x="178" y="386" width="38" height="54" rx="19" fill={`url(#${backId})`} />
      <rect x="296" y="386" width="38" height="54" rx="19" fill={`url(#${backId})`} />
      <rect
        x="148"
        y="132"
        width="216"
        height="272"
        rx="44"
        fill={`url(#${bodyId})`}
        mask={`url(#${bodyCutId})`}
      />
      <rect
        x="150"
        y="134"
        width="212"
        height="268"
        rx="42"
        stroke={`url(#${rimId})`}
        strokeWidth="3.5"
        mask={`url(#${bodyCutId})`}
      />
    </svg>
  );
};

/**
 * Custom 24×24 outline Trips navigation icon matching the Itinerant carry-on app icon:
 * rounded arch handle, tall suitcase silhouette, centered "i" stem, and bottom wheels.
 */
export const TripsIcon: React.FC<{
  size?: number;
  strokeWidth?: number;
}> = ({ size = 18, strokeWidth = 2.2 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ display: 'block', flexShrink: 0 }}
  >
    <path d="M 9.25 6.75 V 5 A 2.75 2.75 0 0 1 14.75 5 V 6.75" />
    <rect x="6" y="6.75" width="12" height="13.5" rx="2.75" />
    <line x1="12" y1="10.75" x2="12" y2="16.25" />
    <line x1="8.75" y1="20.25" x2="8.75" y2="21.75" />
    <line x1="15.25" y1="20.25" x2="15.25" y2="21.75" />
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
  return getTripAccentSpec(accent).swatch;
}
