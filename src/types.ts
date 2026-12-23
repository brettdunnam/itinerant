export type ItemCategory =
  | 'flight'
  | 'train'
  | 'bus'
  | 'car'
  | 'stay'
  | 'dining'
  | 'ticket'
  | 'activity';

export type TripAccent = 'vermilion' | 'cobalt' | 'ochre' | 'pine' | 'terracotta';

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
  startTime: string; // HH:mm (24h)
  endTime?: string; // HH:mm (24h)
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
  items: ItineraryItem[];
  updatedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type MapsProvider = 'auto' | 'apple' | 'google';
export type TimeFormat = '12h' | '24h';
export type ViewMode = 'agenda' | 'hours' | 'map';

export interface AppSettings {
  theme: ThemePreference;
  mapsProvider: MapsProvider;
  timeFormat: TimeFormat;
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

export const TRIP_ACCENTS: { id: TripAccent; label: string; colorVar: string }[] = [
  { id: 'vermilion', label: 'Vermilion', colorVar: 'var(--accent-vermilion)' },
  { id: 'cobalt', label: 'Cobalt', colorVar: 'var(--accent-cobalt)' },
  { id: 'ochre', label: 'Ochre', colorVar: 'var(--accent-ochre)' },
  { id: 'pine', label: 'Pine', colorVar: 'var(--accent-pine)' },
  { id: 'terracotta', label: 'Terracotta', colorVar: 'var(--accent-terracotta)' },
];
