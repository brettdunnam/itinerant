export type ItemCategory =
  | 'flight'
  | 'train'
  | 'bus'
  | 'car'
  | 'stay'
  | 'dining'
  | 'ticket'
  | 'activity';

export type TripAccent =
  | 'vermilion'
  | 'garnet'
  | 'terracotta'
  | 'ochre'
  | 'olive'
  | 'pine'
  | 'teal'
  | 'cobalt'
  | 'indigo'
  | 'plum'
  | 'slate'
  | 'obsidian';

export interface LocationPoint {
  name?: string;
  address: string;
  lat?: number;
  lng?: number;
}

export interface ItemAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  storagePath?: string;
  addedAt: string;
}

export interface ItineraryItem {
  id: string;
  date: string; // YYYY-MM-DD (departure / start date)
  endDate?: string; // YYYY-MM-DD (optional, for overnight / +1 day flights & transit)
  startTime: string; // HH:mm (24h) or '' for Anytime (untimed)
  endTime?: string; // HH:mm (24h)
  sortOrder?: number; // Explicit per-day display order set via drag-and-drop
  category: ItemCategory;
  title: string;
  subtitle?: string;
  location?: LocationPoint;
  arrivalLocation?: LocationPoint;
  confirmationCode?: string;
  carrier?: string;
  routeNumber?: string;
  seat?: string;
  gateOrPlatform?: string;
  notes?: string;
  cost?: string;
  attachments?: ItemAttachment[];
}

export interface Trip {
  id: string;
  title: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  accent: TripAccent;
  notes?: string;
  documents?: ItemAttachment[];
  items: ItineraryItem[];
  updatedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type MapsProvider = 'auto' | 'apple' | 'google';
export type TimeFormat = '12h' | '24h';
export type DesktopLayout = 'agenda' | 'split' | 'map';
export type MobileSheetDetent = 'full' | 'peek' | 'half' | 'map';

export interface AppSettings {
  theme: ThemePreference;
  mapsProvider: MapsProvider;
  timeFormat: TimeFormat;
  fullBleedColor: boolean;
}

export const CATEGORY_META: Record<
  ItemCategory,
  {
    label: string;
    shortLabel: string;
    noun: string;
    accentVar: string;
    shape: 'circle' | 'bars' | 'pill' | 'square' | 'half' | 'triangle' | 'diamond';
  }
> = {
  flight: {
    label: 'Flight',
    shortLabel: 'Flight',
    noun: 'Flight',
    accentVar: 'var(--accent-vermilion)',
    shape: 'circle',
  },
  train: {
    label: 'Train',
    shortLabel: 'Train',
    noun: 'Train',
    accentVar: 'var(--accent-cobalt)',
    shape: 'bars',
  },
  bus: {
    label: 'Bus / Transit',
    shortLabel: 'Bus',
    noun: 'Bus',
    accentVar: 'var(--accent-cobalt)',
    shape: 'pill',
  },
  car: {
    label: 'Car / Drive',
    shortLabel: 'Car',
    noun: 'Drive',
    accentVar: 'var(--accent-cobalt)',
    shape: 'pill',
  },
  stay: {
    label: 'Stay',
    shortLabel: 'Stay',
    noun: 'Stay',
    accentVar: 'var(--accent-ochre)',
    shape: 'square',
  },
  dining: {
    label: 'Dining',
    shortLabel: 'Dining',
    noun: 'Reservation',
    accentVar: 'var(--accent-terracotta)',
    shape: 'half',
  },
  ticket: {
    label: 'Museum / Ticket',
    shortLabel: 'Ticket',
    noun: 'Ticket',
    accentVar: 'var(--accent-pine)',
    shape: 'triangle',
  },
  activity: {
    label: 'Activity',
    shortLabel: 'Activity',
    noun: 'Activity',
    accentVar: 'var(--ink-primary)',
    shape: 'diamond',
  },
};

export interface TripAccentSpec {
  id: TripAccent;
  label: string;
  swatch: string;
  bg: string;
  bgDeep: string;
  colorVar: string;
}

/**
 * 12 curated Paul Rand / Swiss jewel-tone palettes.
 * Every `bg` tone exceeds WCAG AAA (>= 7.9:1) contrast with pure white #FFFFFF text.
 */
export const TRIP_ACCENTS: TripAccentSpec[] = [
  { id: 'vermilion', label: 'Crimson', swatch: '#B82923', bg: '#8F1D18', bgDeep: '#63110E', colorVar: '#8F1D18' },
  { id: 'garnet', label: 'Burgundy', swatch: '#8E2046', bg: '#6B1936', bgDeep: '#470E22', colorVar: '#6B1936' },
  { id: 'terracotta', label: 'Sienna', swatch: '#9E4422', bg: '#7A341A', bgDeep: '#53210E', colorVar: '#7A341A' },
  { id: 'ochre', label: 'Amber', swatch: '#9A6308', bg: '#734904', bgDeep: '#4E3002', colorVar: '#734904' },
  { id: 'olive', label: 'Moss', swatch: '#4E6627', bg: '#394C1C', bgDeep: '#243210', colorVar: '#394C1C' },
  { id: 'pine', label: 'Forest', swatch: '#1D6349', bg: '#144533', bgDeep: '#0B2C20', colorVar: '#144533' },
  { id: 'teal', label: 'Aegean', swatch: '#14667A', bg: '#0F4C5C', bgDeep: '#08323D', colorVar: '#0F4C5C' },
  { id: 'cobalt', label: 'Cobalt', swatch: '#1D4F94', bg: '#163B70', bgDeep: '#0C2447', colorVar: '#163B70' },
  { id: 'indigo', label: 'Midnight', swatch: '#333A85', bg: '#242961', bgDeep: '#161940', colorVar: '#242961' },
  { id: 'plum', label: 'Aubergine', swatch: '#692B6B', bg: '#4E1F4F', bgDeep: '#331234', colorVar: '#4E1F4F' },
  { id: 'slate', label: 'Graphite', swatch: '#3F4C57', bg: '#2C353D', bgDeep: '#1C2228', colorVar: '#2C353D' },
  { id: 'obsidian', label: 'Noir', swatch: '#262624', bg: '#181817', bgDeep: '#0F0F0E', colorVar: '#181817' },
];

export function getTripAccentSpec(accent?: string): TripAccentSpec {
  return TRIP_ACCENTS.find((a) => a.id === accent) || TRIP_ACCENTS[0];
}
