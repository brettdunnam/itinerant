import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Columns2,
  FileInput,
  List,
  Loader2,
  Luggage,
  Mail,
  Map as MapIcon,
  MapPin,
  Monitor,
  Moon,
  PanelLeft,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Smartphone,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import {
  CATEGORY_META,
  TRIP_ACCENTS,
  getTripAccentSpec,
  type AppSettings,
  type DesktopLayout,
  type ItemAttachment,
  type ItineraryItem,
  type MobileSheetDetent,
  type ThemePreference,
  type Trip,
} from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
import {
  addDays,
  createId,
  formatDateRange,
  formatDayHeading,
  formatDestinationLocalTime,
  getDaySpan,
  getTripDates,
  getTripStatus,
  sortDayItems,
  toIsoDate,
} from './lib/dates';
import { downloadTripIcs } from './lib/calendar';
import { resolveTripDestinationTimezone } from './data/transitHubs';
import { geocodeBatch, isIOSDevice } from './lib/maps';
import {
  clearShareHash,
  createShareLink,
  getPendingSyncCount,
  loadOnboarded,
  loadSettings,
  loadTrips,
  mergeImportedTrips,
  readSharedTripFromHash,
  saveOnboarded,
  saveSettings,
  saveTrips,
} from './lib/storage';
import {
  buildLiveShareUrl,
  createOrGetTripShareToken,
  deleteCloudTrip,
  ensureUserProfile,
  fetchLiveSharedTrip,
  getForwardingAddress,
  isRecentLocalCloudWrite,
  subscribeToCloudTrips,
  supabase,
  syncLocalAndCloudTrips,
  upsertCloudTrip,
  type UserProfile,
} from './lib/supabase';
import { useSheetSwipeDismiss } from './hooks/useSheetSwipeDismiss';
import { BrandMark, getAccentCssVar } from './components/GeometricMark';
import { AgendaView } from './components/AgendaView';
import { DayJumpMenu } from './components/DayJumpMenu';
import { SidebarTripRow } from './components/SidebarTripRow';

// Lazy-load secondary views & modals so iPhone cold-start JS stays lean and instant
const MapView = lazy(() => import('./components/MapView'));
const DocumentLightbox = lazy(() =>
  import('./components/DocumentLightbox').then((m) => ({
    default: m.DocumentLightbox,
  }))
);
const ItemModal = lazy(() =>
  import('./components/ItemModal').then((m) => ({ default: m.ItemModal }))
);
const ItemDetailModal = lazy(() =>
  import('./components/ItemDetailModal').then((m) => ({
    default: m.ItemDetailModal,
  }))
);
const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal }))
);
const TripModal = lazy(() =>
  import('./components/TripModal').then((m) => ({ default: m.TripModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  }))
);
const TripDocsModal = lazy(() =>
  import('./components/TripDocsModal').then((m) => ({
    default: m.TripDocsModal,
  }))
);
const SearchModal = lazy(() =>
  import('./components/SearchModal').then((m) => ({ default: m.SearchModal }))
);

function useResolvedTheme(pref: ThemePreference): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  return systemDark ? 'dark' : 'light';
}

function groupTripsByStatus(trips: Trip[], todayIso: string): {
  active: Trip[];
  upcoming: Trip[];
  past: Trip[];
  ordered: Trip[];
} {
  const active: Trip[] = [];
  const upcoming: Trip[] = [];
  const past: Trip[] = [];

  for (const trip of trips) {
    const start = trip.startDate || '';
    const end = trip.endDate || start;
    if (start && todayIso >= start && todayIso <= end) {
      active.push(trip);
    } else if (start && start > todayIso) {
      upcoming.push(trip);
    } else {
      past.push(trip);
    }
  }

  active.sort((a, b) => a.startDate.localeCompare(b.startDate));
  upcoming.sort((a, b) => a.startDate.localeCompare(b.startDate));
  // Past trips: most recent first, oldest at the very bottom
  past.sort(
    (a, b) =>
      (b.endDate || b.startDate).localeCompare(a.endDate || a.startDate) ||
      b.startDate.localeCompare(a.startDate)
  );

  return {
    active,
    upcoming,
    past,
    ordered: [...active, ...upcoming, ...past],
  };
}

export const App: React.FC = () => {
  const [todayIso, setTodayIso] = useState<string>(() => toIsoDate(new Date()));
  const [trips, setTrips] = useState<Trip[]>(() => loadTrips());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTripId, setActiveTripId] = useState<string>(() => {
    const grouped = groupTripsByStatus(loadTrips(), toIsoDate(new Date()));
    return grouped.ordered[0]?.id || '';
  });
  const [desktopLayout, setDesktopLayout] = useState<DesktopLayout>('split');
  const [mobileDetent, setMobileDetent] = useState<MobileSheetDetent>('full');
  const [sheetDragY, setSheetDragY] = useState<number | null>(null);
  const [mapReady, setMapReady] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [selectedPinItemId, setSelectedPinItemId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | 'all'>('all');
  const [upcomingCollapsed, setUpcomingCollapsed] = useState(false);
  const [pastCollapsed, setPastCollapsed] = useState(true);

  // Desktop collapsible sidebar vs Mobile bottom-up Trips sheet
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Modals
  const [viewingItem, setViewingItem] = useState<ItineraryItem | null>(null);
  const [editingItem, setEditingItem] = useState<ItineraryItem | null>(null);
  const [creatingItemDefaults, setCreatingItemDefaults] = useState<{
    date: string;
    startTime?: string;
  } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [tripModalState, setTripModalState] = useState<{
    open: boolean;
    trip?: Trip;
  }>({ open: false });
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    authMode?: 'signin' | 'signup';
    focusInstall?: boolean;
  }>({ open: false });
  const [tripDocsOpen, setTripDocsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarMenuTripId, setSidebarMenuTripId] = useState<string | null>(null);
  const [sidebarSwipeTripId, setSidebarSwipeTripId] = useState<string | null>(null);

  // Supabase Auth + Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [onboarded, setOnboarded] = useState<boolean>(() => loadOnboarded());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() =>
    getPendingSyncCount()
  );
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const sheetDragRef = useRef<{
    startY: number;
    startX: number;
    baseY: number;
    lastY: number;
    lastTime: number;
    vy: number;
    source: 'handle' | 'body';
    engaged: boolean;
  } | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const tripsRef = useRef<Trip[]>(trips);
  tripsRef.current = trips;
  const syncInFlightRef = useRef(false);
  const realtimeTimerRef = useRef<number | null>(null);

  // Incoming shared trip via URL hash or live ?share= token
  const [incomingSharedTrip, setIncomingSharedTrip] = useState<Trip | null>(null);
  const [liveShareToken, setLiveShareToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });
  const [liveSharedTrip, setLiveSharedTrip] = useState<Trip | null>(null);
  const [quickPreviewAttachments, setQuickPreviewAttachments] = useState<
    ItemAttachment[] | null
  >(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [scrolledDayNum, setScrolledDayNum] = useState<number | null>(null);
  const [scrolledDayIso, setScrolledDayIso] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [heroTitleHidden, setHeroTitleHidden] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => {
      if (typeof window === 'undefined') return null;
      const early = (
        window as unknown as {
          __itinerantInstallPrompt?: BeforeInstallPromptEvent;
        }
      ).__itinerantInstallPrompt;
      return early ?? null;
    }
  );
  const [isInstalledOnDevice, setIsInstalledOnDevice] = useState<boolean>(() => {
    try {
      return localStorage.getItem('itinerant:v1:pwa-installed') === '1';
    } catch {
      return false;
    }
  });
  const [installInfoOpen, setInstallInfoOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    if (standalone) {
      try {
        localStorage.setItem('itinerant:v1:pwa-installed', '1');
      } catch {
        // Ignore storage errors
      }
    }
    return standalone;
  });

  const resolvedTheme = useResolvedTheme(settings.theme);

  // Listen for PWA install prompt (Chrome / Edge desktop & Android), plus pick up any event
  // captured synchronously in index.html before React mounted and check OS-level installation
  useEffect(() => {
    const win = window as unknown as {
      __itinerantInstallPrompt?: BeforeInstallPromptEvent;
    };
    if (win.__itinerantInstallPrompt) {
      setInstallPrompt(win.__itinerantInstallPrompt);
      setIsInstalledOnDevice(false);
      try {
        localStorage.removeItem('itinerant:v1:pwa-installed');
      } catch {
        // Ignore
      }
    }

    // Check Chromium's getInstalledRelatedApps() to detect an already-installed desktop/Android PWA
    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
    };
    if (typeof nav.getInstalledRelatedApps === 'function') {
      nav
        .getInstalledRelatedApps()
        .then((related) => {
          if (Array.isArray(related) && related.length > 0) {
            setIsInstalledOnDevice(true);
            try {
              localStorage.setItem('itinerant:v1:pwa-installed', '1');
            } catch {
              // Ignore
            }
          }
        })
        .catch(() => undefined);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      win.__itinerantInstallPrompt = e as BeforeInstallPromptEvent;
      setInstallPrompt(e as BeforeInstallPromptEvent);
      setIsInstalledOnDevice(false);
      try {
        localStorage.removeItem('itinerant:v1:pwa-installed');
      } catch {
        // Ignore
      }
    };
    const onInstalled = () => {
      delete win.__itinerantInstallPrompt;
      setInstallPrompt(null);
      setIsStandalone(true);
      setIsInstalledOnDevice(true);
      try {
        localStorage.setItem('itinerant:v1:pwa-installed', '1');
      } catch {
        // Ignore
      }
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handlePromptInstall = async () => {
    const win = window as unknown as {
      __itinerantInstallPrompt?: BeforeInstallPromptEvent;
    };
    const promptEvt = installPrompt || win.__itinerantInstallPrompt || null;
    if (promptEvt) {
      try {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        delete win.__itinerantInstallPrompt;
        setInstallPrompt(null);
        if (choice.outcome === 'accepted') {
          setIsStandalone(true);
          setIsInstalledOnDevice(true);
          try {
            localStorage.setItem('itinerant:v1:pwa-installed', '1');
          } catch {
            // Ignore
          }
          showToast('Itinerant installed');
        }
        return;
      } catch {
        delete win.__itinerantInstallPrompt;
        setInstallPrompt(null);
      }
    }
    // No native prompt available: show a focused prompt (already installed on PC, or manual browser steps)
    setMobileDrawerOpen(false);
    setInstallInfoOpen(true);
  };

  // Persist trips & settings
  useEffect(() => {
    saveTrips(trips);
  }, [trips]);

  // Supabase Auth session listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
      if (session?.user) {
        saveOnboarded();
        setOnboarded(true);
      } else {
        setProfile(null);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const pullCloudTrips = useCallback(
    async (
      userId: string,
      options?: { uploadUntrackedLocal?: boolean }
    ): Promise<number> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 0;
      }
      if (syncInFlightRef.current) {
        return 0;
      }
      syncInFlightRef.current = true;
      setSyncing(true);
      try {
        const result = await syncLocalAndCloudTrips(
          userId,
          tripsRef.current,
          options
        );
        if (result) {
          // Only trigger a React state update if cloud data actually changed
          const prevJson = JSON.stringify(tripsRef.current);
          const nextJson = JSON.stringify(result.trips);
          if (prevJson !== nextJson) {
            setTrips(result.trips);
            setActiveTripId((curr) =>
              result.trips.some((t) => t.id === curr)
                ? curr
                : groupTripsByStatus(result.trips, toIsoDate(new Date())).ordered[0]
                    ?.id || ''
            );
          }
        }
        return result?.flushedCount ?? 0;
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    []
  );

  const userId = user?.id ?? null;

  // Initial merge sync + debounced Realtime subscription (keyed on userId, never unstable user object)
  useEffect(() => {
    if (!userId || !user) return;
    let active = true;

    (async () => {
      const userProfile = await ensureUserProfile(user);
      if (active && userProfile) setProfile(userProfile);
      if (active) {
        await pullCloudTrips(userId, { uploadUntrackedLocal: true });
      }
    })();

    const channel = subscribeToCloudTrips(userId, () => {
      // Ignore our own write echoes and debounce remote bursts so Realtime never loops
      if (isRecentLocalCloudWrite(3500)) return;
      if (realtimeTimerRef.current) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        void pullCloudTrips(userId);
      }, 350);
    });

    return () => {
      active = false;
      if (realtimeTimerRef.current) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, pullCloudTrips]);

  // Listen for Service Worker updates, online/offline transitions & auto-sync on app resume
  useEffect(() => {
    const checkForAppUpdate = async () => {
      if (!('serviceWorker' in navigator)) return;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) return;
        if (reg.waiting) setUpdateReady(true);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateReady(true);
            }
          });
        });
        await reg.update();
      } catch {
        // Ignore offline SW update check errors
      }
    };

    void checkForAppUpdate();

    const onOnline = () => {
      setIsOnline(true);
      void checkForAppUpdate();
      if (userId) {
        void pullCloudTrips(userId).then((flushed) => {
          if (flushed > 0) {
            showToast('Back online · Offline edits synced');
          }
        });
      }
    };

    const onOffline = () => {
      setIsOnline(false);
      showToast('Offline — changes stay saved on this device');
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setTodayIso(toIsoDate(new Date()));
        setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
        void checkForAppUpdate();
        if (userId && (typeof navigator === 'undefined' || navigator.onLine)) {
          void pullCloudTrips(userId);
        }
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, pullCloudTrips]);

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('Offline — showing saved trips');
      return;
    }
    setRefreshing(true);

    let hasSwUpdate = false;
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            hasSwUpdate = true;
          } else if (reg.installing) {
            hasSwUpdate = true;
          }
        }
      } catch {
        // Offline or SW unavailable
      }
    }

    if (hasSwUpdate) {
      window.setTimeout(() => window.location.reload(), 120);
      return;
    }

    if (liveShareToken) {
      const fresh = await fetchLiveSharedTrip(liveShareToken);
      setRefreshing(false);
      if (fresh) {
        setLiveSharedTrip(fresh);
        showToast('Live itinerary updated');
      } else {
        showToast('This shared link is no longer active');
      }
      return;
    }

    if (user) {
      await pullCloudTrips(user.id);
      setRefreshing(false);
      showToast('Synced & up to date');
    } else {
      window.location.reload();
    }
  }, [refreshing, user, pullCloudTrips, liveShareToken]);

  const getDetentY = useCallback((detent: MobileSheetDetent): number => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    switch (detent) {
      case 'full':
        return 0;
      case 'peek':
        return Math.round(vh * 0.30);
      case 'half':
        return Math.round(vh * 0.52);
      case 'map':
        return Math.max(220, vh - 154);
    }
  }, []);

  const handleSheetTouchStart = (
    e: React.TouchEvent<HTMLElement>,
    source: 'handle' | 'body'
  ) => {
    if (!isMobileViewport || e.touches.length !== 1) return;
    if (document.body.classList.contains('is-dragging-agenda')) return;
    const t = e.touches[0];
    const scrollEl = scrollContainerRef.current;
    if (source === 'body' && scrollEl && scrollEl.scrollTop > 2 && mobileDetent !== 'map') {
      sheetDragRef.current = null;
      return;
    }
    sheetDragRef.current = {
      startY: t.clientY,
      startX: t.clientX,
      baseY: getDetentY(mobileDetent),
      lastY: t.clientY,
      lastTime: performance.now(),
      vy: 0,
      source,
      engaged: false,
    };
  };

  const handleSheetTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const st = sheetDragRef.current;
    if (!st || !isMobileViewport || e.touches.length !== 1) return;
    if (document.body.classList.contains('is-dragging-agenda')) {
      sheetDragRef.current = null;
      setSheetDragY(null);
      return;
    }
    const t = e.touches[0];
    const dy = t.clientY - st.startY;
    const dx = t.clientX - st.startX;

    if (!st.engaged) {
      if (Math.hypot(dx, dy) < 8) return;
      // Ignore horizontal swipes (row swipe actions)
      if (Math.abs(dx) > Math.abs(dy) * 0.9) {
        sheetDragRef.current = null;
        return;
      }
      if (st.source === 'body') {
        const scrollEl = scrollContainerRef.current;
        const atTop = !scrollEl || scrollEl.scrollTop <= 2;
        if (mobileDetent === 'full' && (dy <= 0 || !atTop)) {
          // Normal downward scroll through the Agenda
          sheetDragRef.current = null;
          return;
        }
        if ((mobileDetent === 'peek' || mobileDetent === 'half') && dy < 0 && !atTop) {
          sheetDragRef.current = null;
          return;
        }
        if ((mobileDetent === 'peek' || mobileDetent === 'half') && dy > 0 && !atTop) {
          sheetDragRef.current = null;
          return;
        }
      }
      st.engaged = true;
      setMapReady(true);
    }

    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.vy = (t.clientY - st.lastY) / dt;
    st.lastY = t.clientY;
    st.lastTime = now;

    const maxY = getDetentY('map');
    const rawY = st.baseY + dy;
    const clampedY =
      rawY < 0
        ? 0
        : rawY > maxY
          ? maxY + (rawY - maxY) * 0.25
          : rawY;
    setSheetDragY(clampedY);
  };

  const handleSheetTouchEnd = () => {
    const st = sheetDragRef.current;
    sheetDragRef.current = null;
    if (!st || !st.engaged) {
      setSheetDragY(null);
      return;
    }

    const order: MobileSheetDetent[] = ['full', 'peek', 'half', 'map'];
    const currentIdx = order.indexOf(mobileDetent);
    const currentY = sheetDragY ?? st.baseY;
    const vy = st.vy;

    let nextDetent: MobileSheetDetent = mobileDetent;

    if (vy > 0.35) {
      const step = vy > 0.95 ? 2 : 1;
      nextDetent = order[Math.min(order.length - 1, currentIdx + step)];
    } else if (vy < -0.35) {
      const step = vy < -0.95 ? 2 : 1;
      nextDetent = order[Math.max(0, currentIdx - step)];
    } else {
      // Snap to closest detent
      let bestDetent = order[0];
      let bestDist = Infinity;
      for (const d of order) {
        const dist = Math.abs(currentY - getDetentY(d));
        if (dist < bestDist) {
          bestDist = dist;
          bestDetent = d;
        }
      }
      nextDetent = bestDetent;
    }

    setSheetDragY(null);
    setMobileDetent(nextDetent);
  };

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Detect shared trip in URL hash (#share=...)
  useEffect(() => {
    const checkHash = () => {
      const shared = readSharedTripFromHash();
      if (shared) setIncomingSharedTrip(shared);
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Load live read-only shared trip when ?share=<token> is present
  useEffect(() => {
    if (!liveShareToken) {
      setLiveSharedTrip(null);
      return;
    }
    let active = true;
    fetchLiveSharedTrip(liveShareToken).then((trip) => {
      if (!active) return;
      if (trip) {
        setLiveSharedTrip(trip);
      } else {
        setLiveSharedTrip(null);
        setLiveShareToken(null);
        window.history.replaceState(null, '', window.location.pathname);
        showToast('Shared trip link was not found or has been disabled');
      }
    });
    return () => {
      active = false;
    };
  }, [liveShareToken]);

  // Track pending offline sync queue changes reactively & reset offline pill dismissal on transitions
  useEffect(() => {
    const syncQueueListener = () => setPendingSyncCount(getPendingSyncCount());
    window.addEventListener('itinerant-sync-queue', syncQueueListener);
    window.addEventListener('storage', syncQueueListener);
    return () => {
      window.removeEventListener('itinerant-sync-queue', syncQueueListener);
      window.removeEventListener('storage', syncQueueListener);
    };
  }, []);

  useEffect(() => {
    if (isOnline) setOfflineDismissed(false);
  }, [isOnline]);

  // Only show a quiet red alert dot on Settings when offline or when signed-in changes are waiting to sync
  const hasSyncAlert = !isOnline || (Boolean(user) && pendingSyncCount > 0);
  const syncAlertDotColor = hasSyncAlert ? '#FF453A' : undefined;

  // Refresh destination local time clock every minute
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = useCallback(
    (msg: string, action?: { label: string; onAction: () => void }) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        message: msg,
        actionLabel: action?.label,
        onAction: action?.onAction,
      });
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast(null);
          toastTimerRef.current = null;
        },
        action ? 5500 : 2800
      );
    },
    []
  );

  const groupedTrips = useMemo(
    () => groupTripsByStatus(trips, todayIso),
    [trips, todayIso]
  );

  const ownActiveTrip = useMemo(
    () =>
      trips.find((t) => t.id === activeTripId) ||
      groupedTrips.ordered[0] ||
      null,
    [trips, activeTripId, groupedTrips]
  );

  const isReadOnlyShare = Boolean(liveSharedTrip);
  const activeTrip = liveSharedTrip || ownActiveTrip;

  const destinationLocalTime = useMemo(() => {
    if (!activeTrip) return null;
    const resolved = resolveTripDestinationTimezone(activeTrip);
    if (!resolved) return null;
    return formatDestinationLocalTime(
      resolved.tz,
      resolved.placeLabel,
      settings.timeFormat,
      nowTick
    );
  }, [activeTrip, settings.timeFormat, nowTick]);

  const clearLiveShareUrl = () => {
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState(null, '', cleanUrl);
    setLiveShareToken(null);
    setLiveSharedTrip(null);
  };

  const handleSelectOwnTrip = (tripId: string) => {
    if (liveShareToken) clearLiveShareUrl();
    setActiveTripId(tripId);
    setSelectedDay('all');
    setMobileDrawerOpen(false);
  };

  const handleSaveLiveShareCopy = () => {
    if (!liveSharedTrip) return;
    const copy: Trip = {
      ...liveSharedTrip,
      id: createId('trip'),
      updatedAt: new Date().toISOString(),
    };
    setTrips((prev) => [...prev, copy]);
    setActiveTripId(copy.id);
    if (user) void upsertCloudTrip(user.id, copy);
    clearLiveShareUrl();
    showToast(`Saved copy of “${copy.title}”`);
  };

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 899px)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Quietly warm up MapLibre on mobile shortly after initial paint so first pull-down is instant
  useEffect(() => {
    if (mapReady || !activeTrip) return;
    if (!isMobileViewport || mobileDetent !== 'full') {
      setMapReady(true);
      return;
    }
    const t = window.setTimeout(() => setMapReady(true), 850);
    return () => window.clearTimeout(t);
  }, [mapReady, activeTrip, isMobileViewport, mobileDetent]);

  const activePalette = activeTrip ? getTripAccentSpec(activeTrip.accent) : null;
  const isMobileColorTrip = Boolean(
    isMobileViewport && settings.fullBleedColor && activeTrip && activePalette
  );
  // Full-bleed jewel status bar ONLY when mobile Agenda sheet reaches the very top ('full')
  const isFullBleedActive = Boolean(isMobileColorTrip && mobileDetent === 'full' && sheetDragY === null);

  // Apply theme to document, html/body overscroll bg & dynamic iOS status bar theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    const barColor =
      isFullBleedActive && activePalette
        ? activePalette.bg
        : resolvedTheme === 'dark'
          ? '#131312'
          : '#FFFFFF';
    document.documentElement.style.backgroundColor = barColor;
    document.body.style.backgroundColor = barColor;
    const metaTags = document.querySelectorAll('meta[name="theme-color"]');
    metaTags.forEach((tag) => {
      tag.removeAttribute('media');
      tag.setAttribute('content', barColor);
    });
  }, [resolvedTheme, isFullBleedActive, activePalette]);

  const tripDates = useMemo(() => {
    if (!activeTrip) return [];
    return getTripDates(activeTrip.startDate, activeTrip.endDate, activeTrip.items);
  }, [activeTrip]);

  // Sync browser tab title with the active trip (Apple HIG Branding)
  useEffect(() => {
    document.title = activeTrip
      ? `${activeTrip.title} · Itinerant`
      : 'Itinerant';
  }, [activeTrip]);

  // Reset scroll-linked mobile topbar title & day context when switching trips or days
  useEffect(() => {
    setHeroTitleHidden(false);
    setScrolledDayNum(null);
    setScrolledDayIso(null);
    setSelectedPinItemId(null);
  }, [activeTripId, selectedDay, liveShareToken]);

  const handleWorkspaceScroll = (e: React.UIEvent<HTMLElement>) => {
    const container = e.currentTarget;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const hidden = container.scrollTop > 56;
      setHeroTitleHidden((prev) => (prev === hidden ? prev : hidden));

      if (selectedDay === 'all' && tripDates.length > 1) {
        const sections = container.querySelectorAll<HTMLElement>('[data-day-num]');
        let currentDay: number | null = null;
        let currentIso: string | null = null;
        for (const sec of sections) {
          if (sec.getBoundingClientRect().top <= 160) {
            const num = parseInt(sec.dataset.dayNum || '', 10);
            if (!Number.isNaN(num)) currentDay = num;
            if (sec.dataset.agendaDay) currentIso = sec.dataset.agendaDay;
          } else {
            break;
          }
        }
        setScrolledDayNum((prev) => (prev === currentDay ? prev : currentDay));
        const nextIso = container.scrollTop > 56 ? currentIso : null;
        setScrolledDayIso((prev) => (prev === nextIso ? prev : nextIso));
      }
    });
  };

  // Ensure selectedDay stays valid when switching trips
  useEffect(() => {
    if (selectedDay !== 'all' && !tripDates.includes(selectedDay)) {
      setSelectedDay('all');
    }
  }, [tripDates, selectedDay]);

  const handleSelectDay = (day: string | 'all') => {
    setSelectedDay(day);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPinFromMap = useCallback(
    (item: ItineraryItem) => {
      setSelectedPinItemId(item.id);
      if (isMobileViewport && mobileDetent === 'map') {
        setMobileDetent('half');
      }
      window.setTimeout(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const rowEl = container.querySelector<HTMLElement>(
          `[data-agenda-item-id="${CSS.escape(item.id)}"]`
        );
        if (!rowEl) return;
        const cRect = container.getBoundingClientRect();
        const rRect = rowEl.getBoundingClientRect();
        const targetTop =
          container.scrollTop +
          (rRect.top - cRect.top) -
          Math.max(24, (container.clientHeight - rowEl.offsetHeight) / 3);
        container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }, isMobileViewport && mobileDetent === 'map' ? 280 : 20);
      window.setTimeout(() => {
        setSelectedPinItemId((curr) => (curr === item.id ? null : curr));
      }, 2200);
    },
    [isMobileViewport, mobileDetent]
  );

  const handleToggleSidebar = () => {
    if (window.innerWidth < 900) {
      setMobileDrawerOpen((v) => !v);
    } else {
      setDesktopSidebarOpen((v) => !v);
    }
  };

  const updateActiveTrip = (updater: (trip: Trip) => Trip) => {
    if (!activeTrip) return;
    const updated: Trip = {
      ...updater(activeTrip),
      updatedAt: new Date().toISOString(),
    };
    setTrips((prev) => prev.map((t) => (t.id === activeTrip.id ? updated : t)));
    if (user) {
      void upsertCloudTrip(user.id, updated);
    }
  };

  const handleSaveItem = (item: ItineraryItem) => {
    const noun = CATEGORY_META[item.category].noun;
    if (!activeTrip) {
      const newTrip: Trip = {
        id: createId('trip'),
        title: item.title || 'New Trip',
        destination: item.location?.name || item.location?.address || '',
        startDate: item.date,
        endDate: item.date,
        accent: 'vermilion',
        items: [item],
        updatedAt: new Date().toISOString(),
      };
      setTrips([newTrip]);
      setActiveTripId(newTrip.id);
      setSelectedDay('all');
      if (user) void upsertCloudTrip(user.id, newTrip);
      setEditingItem(null);
      setCreatingItemDefaults(null);
      showToast(`Created trip with ${noun.toLowerCase()}`);
      return;
    }
    updateActiveTrip((trip) => {
      const exists = trip.items.some((i) => i.id === item.id);
      const nextItems = exists
        ? trip.items.map((i) => (i.id === item.id ? item : i))
        : [...trip.items, item];
      const nextStart = item.date < trip.startDate ? item.date : trip.startDate;
      const itemLatest =
        item.endDate && item.endDate > item.date ? item.endDate : item.date;
      const nextEnd = itemLatest > trip.endDate ? itemLatest : trip.endDate;
      return { ...trip, startDate: nextStart, endDate: nextEnd, items: nextItems };
    });
    setEditingItem(null);
    setCreatingItemDefaults(null);
    showToast(editingItem ? `${noun} updated` : `${noun} added`);
  };

  const handleDuplicateItem = (source: ItineraryItem) => {
    if (!activeTrip || isReadOnlyShare) return;
    const copy: ItineraryItem = {
      ...source,
      id: createId('item'),
      location: source.location ? { ...source.location } : undefined,
      arrivalLocation: source.arrivalLocation
        ? { ...source.arrivalLocation }
        : undefined,
      attachments: undefined,
    };
    updateActiveTrip((trip) => ({
      ...trip,
      items: [...trip.items, copy],
    }));
    setViewingItem(null);
    showToast(`Duplicated “${source.title}”`, {
      label: 'Edit',
      onAction: () => setEditingItem(copy),
    });
  };

  const handleMoveItemToDay = (itemId: string, targetDate: string) => {
    if (!activeTrip || isReadOnlyShare) return;
    let movedTitle = '';
    updateActiveTrip((trip) => ({
      ...trip,
      items: trip.items.map((i) => {
        if (i.id !== itemId) return i;
        movedTitle = i.title;
        const span =
          i.endDate && i.endDate > i.date ? getDaySpan(i.date, i.endDate) : 0;
        return {
          ...i,
          date: targetDate,
          endDate: span > 0 ? addDays(targetDate, span) : undefined,
          sortOrder: undefined,
        };
      }),
    }));
    const dayHead = formatDayHeading(targetDate).compact;
    showToast(movedTitle ? `Moved “${movedTitle}” to ${dayHead}` : `Moved to ${dayHead}`);
  };

  const handleReorderItem = (
    itemId: string,
    targetDate: string,
    targetIndex: number
  ) => {
    if (!activeTrip || isReadOnlyShare) return;
    const sourceItem = activeTrip.items.find((i) => i.id === itemId);
    if (!sourceItem) return;

    const oldDate = sourceItem.date;
    const movingAcrossDays = oldDate !== targetDate;

    updateActiveTrip((trip) => {
      const targetDayOthers = sortDayItems(
        trip.items.filter((i) => i.date === targetDate && i.id !== itemId)
      );
      const span =
        sourceItem.endDate && sourceItem.endDate > sourceItem.date
          ? getDaySpan(sourceItem.date, sourceItem.endDate)
          : 0;
      const movedItem: ItineraryItem = movingAcrossDays
        ? {
            ...sourceItem,
            date: targetDate,
            endDate: span > 0 ? addDays(targetDate, span) : undefined,
          }
        : { ...sourceItem };

      const clampedIdx = Math.max(0, Math.min(targetDayOthers.length, targetIndex));
      const newTargetList = [...targetDayOthers];
      newTargetList.splice(clampedIdx, 0, movedItem);

      const targetOrderMap = new Map<string, ItineraryItem>();
      newTargetList.forEach((it, idx) => {
        targetOrderMap.set(it.id, { ...it, sortOrder: idx });
      });

      const oldDayOrderMap = new Map<string, number>();
      if (movingAcrossDays) {
        const remainingOld = sortDayItems(
          trip.items.filter((i) => i.date === oldDate && i.id !== itemId)
        );
        const hadManualOld = remainingOld.some((i) => typeof i.sortOrder === 'number');
        if (hadManualOld) {
          remainingOld.forEach((it, idx) => oldDayOrderMap.set(it.id, idx));
        }
      }

      const nextItems = trip.items.map((it) => {
        const updatedTarget = targetOrderMap.get(it.id);
        if (updatedTarget) return updatedTarget;
        if (oldDayOrderMap.has(it.id)) {
          return { ...it, sortOrder: oldDayOrderMap.get(it.id) };
        }
        return it;
      });

      const nextStart = targetDate < trip.startDate ? targetDate : trip.startDate;
      const latestItemDate =
        movedItem.endDate && movedItem.endDate > targetDate
          ? movedItem.endDate
          : targetDate;
      const nextEnd = latestItemDate > trip.endDate ? latestItemDate : trip.endDate;

      return {
        ...trip,
        startDate: nextStart,
        endDate: nextEnd,
        items: nextItems,
      };
    });

    if (movingAcrossDays) {
      const dayHead = formatDayHeading(targetDate).compact;
      showToast(`Moved “${sourceItem.title}” to ${dayHead}`);
    }
  };

  const handleUpdateTripDocuments = (
    tripId: string,
    documents: ItemAttachment[]
  ) => {
    if (isReadOnlyShare) return;
    setTrips((prev) =>
      prev.map((t) => {
        if (t.id !== tripId) return t;
        const updated: Trip = {
          ...t,
          documents,
          updatedAt: new Date().toISOString(),
        };
        if (user) void upsertCloudTrip(user.id, updated);
        return updated;
      })
    );
  };

  const handleDuplicateTrip = (source: Trip) => {
    const copy: Trip = {
      ...source,
      id: createId('trip'),
      title: `${source.title} (Copy)`,
      documents: undefined,
      items: source.items.map((i) => ({
        ...i,
        id: createId('item'),
        location: i.location ? { ...i.location } : undefined,
        arrivalLocation: i.arrivalLocation ? { ...i.arrivalLocation } : undefined,
        attachments: undefined,
      })),
      updatedAt: new Date().toISOString(),
    };
    setTrips((prev) => [...prev, copy]);
    setActiveTripId(copy.id);
    setSelectedDay('all');
    if (user) void upsertCloudTrip(user.id, copy);
    showToast(`Duplicated “${source.title}”`, {
      label: 'Edit',
      onAction: () => setTripModalState({ open: true, trip: copy }),
    });
  };

  const handleDeleteItem = (itemId: string) => {
    const deletedTripId = activeTrip?.id;
    const deletedItem = activeTrip?.items.find((i) => i.id === itemId);
    updateActiveTrip((trip) => ({
      ...trip,
      items: trip.items.filter((i) => i.id !== itemId),
    }));
    setEditingItem(null);
    setViewingItem(null);

    if (deletedTripId && deletedItem) {
      showToast('Removed from itinerary', {
        label: 'Undo',
        onAction: () => {
          setTrips((prev) =>
            prev.map((t) => {
              if (t.id !== deletedTripId) return t;
              const next: Trip = {
                ...t,
                items: t.items.some((i) => i.id === deletedItem.id)
                  ? t.items
                  : [...t.items, deletedItem],
                updatedAt: new Date().toISOString(),
              };
              if (user) {
                queueMicrotask(() => {
                  void upsertCloudTrip(user.id, next);
                });
              }
              return next;
            })
          );
          showToast('Restored');
        },
      });
    } else {
      showToast('Removed from itinerary');
    }
  };

  const handleUpdateItemAttachments = (
    itemId: string,
    attachments: ItemAttachment[]
  ) => {
    updateActiveTrip((trip) => ({
      ...trip,
      items: trip.items.map((i) =>
        i.id === itemId ? { ...i, attachments } : i
      ),
    }));
    setViewingItem((curr) =>
      curr && curr.id === itemId ? { ...curr, attachments } : curr
    );
  };

  const handleUpdateItemCoords = (itemId: string, lat: number, lng: number) => {
    updateActiveTrip((trip) => ({
      ...trip,
      items: trip.items.map((i) =>
        i.id === itemId && i.location
          ? { ...i, location: { ...i.location, lat, lng } }
          : i
      ),
    }));
  };

  const backgroundPinTripItems = useCallback(
    (tripId: string, itemsToCheck: ItineraryItem[], cityBias?: string) => {
      const pendingQueries: string[] = [];
      for (const item of itemsToCheck) {
        if (item.location?.address && item.location.lat === undefined) {
          pendingQueries.push(item.location.address.trim());
        }
        if (
          item.arrivalLocation?.address &&
          item.arrivalLocation.lat === undefined
        ) {
          pendingQueries.push(item.arrivalLocation.address.trim());
        }
      }
      if (pendingQueries.length === 0) return;

      void geocodeBatch(pendingQueries, cityBias, undefined, 6).then(
        (resolved) => {
          if (resolved.size === 0) return;
          setTrips((prev) =>
            prev.map((t) => {
              if (t.id !== tripId) return t;
              let changed = false;
              const nextItems = t.items.map((item) => {
                let nextItem = item;
                if (
                  nextItem.location?.address &&
                  nextItem.location.lat === undefined
                ) {
                  const hit = resolved.get(nextItem.location.address.trim());
                  if (hit) {
                    changed = true;
                    nextItem = {
                      ...nextItem,
                      location: {
                        ...nextItem.location,
                        address: hit.address || nextItem.location.address,
                        lat: hit.lat,
                        lng: hit.lng,
                      },
                    };
                  }
                }
                if (
                  nextItem.arrivalLocation?.address &&
                  nextItem.arrivalLocation.lat === undefined
                ) {
                  const hit = resolved.get(
                    nextItem.arrivalLocation.address.trim()
                  );
                  if (hit) {
                    changed = true;
                    nextItem = {
                      ...nextItem,
                      arrivalLocation: {
                        ...nextItem.arrivalLocation,
                        address:
                          hit.address || nextItem.arrivalLocation.address,
                        lat: hit.lat,
                        lng: hit.lng,
                      },
                    };
                  }
                }
                return nextItem;
              });
              if (!changed) return t;
              const nextTrip: Trip = {
                ...t,
                items: nextItems,
                updatedAt: new Date().toISOString(),
              };
              if (user) {
                queueMicrotask(() => {
                  void upsertCloudTrip(user.id, nextTrip);
                });
              }
              return nextTrip;
            })
          );
        }
      );
    },
    [user]
  );

  const handleImportItems = (newItems: ItineraryItem[]) => {
    if (!activeTrip && newItems.length > 0) {
      const dates = newItems.map((i) => i.date).sort();
      const first = newItems[0];
      const newTrip: Trip = {
        id: createId('trip'),
        title: first.title || 'New Trip',
        destination: first.location?.name || '',
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        accent: 'vermilion',
        items: newItems,
        updatedAt: new Date().toISOString(),
      };
      setTrips([newTrip]);
      setActiveTripId(newTrip.id);
      setSelectedDay('all');
      if (user) void upsertCloudTrip(user.id, newTrip);
      backgroundPinTripItems(newTrip.id, newItems, newTrip.destination || undefined);
      setImportOpen(false);
      showToast(
        `Created trip with ${newItems.length} ${newItems.length === 1 ? 'item' : 'items'}`
      );
      return;
    }
    const targetTripId = activeTrip?.id;
    const targetDest = activeTrip?.destination || undefined;
    updateActiveTrip((trip) => {
      let nextStart = trip.startDate;
      let nextEnd = trip.endDate;
      for (const item of newItems) {
        if (item.date < nextStart) nextStart = item.date;
        if (item.date > nextEnd) nextEnd = item.date;
      }
      return {
        ...trip,
        startDate: nextStart,
        endDate: nextEnd,
        items: [...trip.items, ...newItems],
      };
    });
    if (targetTripId) {
      backgroundPinTripItems(targetTripId, newItems, targetDest);
    }
    setImportOpen(false);
    showToast(
      `Imported ${newItems.length} ${newItems.length === 1 ? 'item' : 'items'}`
    );
  };

  const handleImportAsNewTrip = (
    title: string,
    destination: string,
    newItems: ItineraryItem[]
  ) => {
    if (newItems.length === 0) return;
    const dates = newItems.map((i) => i.date).sort();
    const nextAccent = TRIP_ACCENTS[trips.length % TRIP_ACCENTS.length].id;
    const newTrip: Trip = {
      id: createId('trip'),
      title: title || 'New Trip',
      destination: destination.trim(),
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      accent: nextAccent,
      items: newItems,
      updatedAt: new Date().toISOString(),
    };
    setTrips((prev) =>
      [...prev, newTrip].sort((a, b) => a.startDate.localeCompare(b.startDate))
    );
    if (user) void upsertCloudTrip(user.id, newTrip);
    backgroundPinTripItems(newTrip.id, newItems, newTrip.destination || undefined);
    setActiveTripId(newTrip.id);
    setSelectedDay('all');
    setImportOpen(false);
    showToast(
      `Created “${newTrip.title}” with ${newItems.length} ${
        newItems.length === 1 ? 'stop' : 'stops'
      }`
    );
  };

  const handleSaveTrip = (trip: Trip) => {
    setTrips((prev) => {
      const exists = prev.some((t) => t.id === trip.id);
      const next = exists
        ? prev.map((t) => (t.id === trip.id ? trip : t))
        : [...prev, trip];
      return next.sort((a, b) => a.startDate.localeCompare(b.startDate));
    });
    if (user) void upsertCloudTrip(user.id, trip);
    setActiveTripId(trip.id);
    setSelectedDay('all');
    setTripModalState({ open: false });
    setMobileDrawerOpen(false);
    showToast(tripModalState.trip ? 'Trip updated' : 'Trip created');
  };

  const handleDeleteTrip = (tripId: string) => {
    const deletedTrip = trips.find((t) => t.id === tripId);
    const remaining = trips.filter((t) => t.id !== tripId);
    setTrips(remaining);
    if (user) void deleteCloudTrip(user.id, tripId);
    if (activeTripId === tripId) {
      setActiveTripId(remaining[0]?.id || '');
    }
    setTripModalState({ open: false });

    if (deletedTrip) {
      showToast(`Deleted “${deletedTrip.title}”`, {
        label: 'Undo',
        onAction: () => {
          const restored: Trip = {
            ...deletedTrip,
            updatedAt: new Date().toISOString(),
          };
          setTrips((prev) =>
            [...prev.filter((t) => t.id !== restored.id), restored].sort((a, b) =>
              a.startDate.localeCompare(b.startDate)
            )
          );
          setActiveTripId(restored.id);
          if (user) void upsertCloudTrip(user.id, restored);
          showToast('Trip restored');
        },
      });
    } else {
      showToast('Trip deleted');
    }
  };

  const handleAcceptSharedTrip = (mode: 'merge' | 'copy') => {
    if (!incomingSharedTrip) return;
    const next = mergeImportedTrips(trips, [incomingSharedTrip], mode);
    setTrips(next);
    const matched =
      mode === 'merge'
        ? incomingSharedTrip.id
        : next[next.length - 1]?.id || incomingSharedTrip.id;
    setActiveTripId(matched);
    setIncomingSharedTrip(null);
    clearShareHash();
    showToast(`Imported “${incomingSharedTrip.title}”`);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied ${code}`);
    } catch {
      showToast(code);
    }
  };

  const defaultAddDate =
    selectedDay !== 'all'
      ? selectedDay
      : scrolledDayIso && tripDates.includes(scrolledDayIso)
        ? scrolledDayIso
        : tripDates.includes(todayIso)
          ? todayIso
          : tripDates[0] || activeTrip?.startDate || todayIso;

  const anyModalOpen = Boolean(
    viewingItem ||
      editingItem ||
      creatingItemDefaults ||
      importOpen ||
      tripModalState.open ||
      settingsModal.open ||
      tripDocsOpen ||
      searchOpen ||
      quickPreviewAttachments
  );

  const tripsSheetSwipe = useSheetSwipeDismiss(() => setMobileDrawerOpen(false));

  // Close sidebar trip popover on outside click
  useEffect(() => {
    if (!sidebarMenuTripId) return;
    const close = () => setSidebarMenuTripId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setSidebarMenuTripId(null);
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [sidebarMenuTripId]);

  const handleQuickShareTrip = async (tripToShare: Trip) => {
    let url: string;
    let isLive = false;
    if (user && isOnline) {
      const { token } = await createOrGetTripShareToken(user.id, tripToShare);
      if (token) {
        url = buildLiveShareUrl(token);
        isLive = true;
      } else {
        url = createShareLink(tripToShare);
      }
    } else {
      url = createShareLink(tripToShare);
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast(
        isLive
          ? `Live link copied for “${tripToShare.title}”`
          : `Share link copied for “${tripToShare.title}”`
      );
    } catch {
      window.prompt('Copy this trip link:', url);
    }
  };

  const handleQuickShareActiveTrip = async () => {
    if (!activeTrip || isReadOnlyShare) return;
    await handleQuickShareTrip(activeTrip);
  };

  // Lock background scroll & keyboard interaction while any modal or mobile Trips sheet is open
  useEffect(() => {
    if (!anyModalOpen && !mobileDrawerOpen && !installInfoOpen) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Layered Escape dismissal: peel off only the single topmost non-form overlay
      // (ItemModal, TripModal, ImportModal & DocumentLightbox handle their own Escape with dirty guards)
      if (quickPreviewAttachments) {
        setQuickPreviewAttachments(null);
      } else if (installInfoOpen) {
        setInstallInfoOpen(false);
      } else if (incomingSharedTrip) {
        setIncomingSharedTrip(null);
      } else if (settingsModal.open) {
        setSettingsModal({ open: false });
      } else if (viewingItem) {
        setViewingItem(null);
      } else if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    anyModalOpen,
    mobileDrawerOpen,
    installInfoOpen,
    quickPreviewAttachments,
    incomingSharedTrip,
    settingsModal.open,
    viewingItem,
  ]);

  // Desktop keyboard shortcuts (Apple HIG Menus & Actions: ⌘K / /, N, 1/2/3, T, [/])
  useEffect(() => {
    if (anyModalOpen || mobileDrawerOpen || !activeTrip) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (key === 'n' && !isReadOnlyShare) {
        e.preventDefault();
        setCreatingItemDefaults({ date: defaultAddDate });
      } else if (key === '1') {
        e.preventDefault();
        setDesktopLayout('agenda');
      } else if (key === '2') {
        e.preventDefault();
        setDesktopLayout('split');
      } else if (key === '3') {
        e.preventDefault();
        setDesktopLayout('map');
      } else if (key === 't' && tripDates.includes(todayIso)) {
        e.preventDefault();
        handleSelectDay(todayIso);
      } else if ((e.key === '[' || e.key === ']') && selectedDay !== 'all') {
        const idx = tripDates.indexOf(selectedDay);
        if (idx === -1) return;
        const nextIdx = e.key === '[' ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < tripDates.length) {
          e.preventDefault();
          handleSelectDay(tripDates[nextIdx]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    mobileDrawerOpen,
    activeTrip,
    isReadOnlyShare,
    defaultAddDate,
    selectedDay,
    tripDates,
    todayIso,
  ]);

  return (
    <div
      className={`app-shell ${anyModalOpen ? 'modal-open' : ''} ${
        mobileDrawerOpen ? 'trips-sheet-open' : ''
      }`.trim()}
    >
      {/* Mobile Bottom Sheet Backdrop */}
      <div
        className={`sidebar-backdrop ${mobileDrawerOpen ? 'visible' : ''}`}
        onClick={() => setMobileDrawerOpen(false)}
      />

      {/* Collapsible Left Sidebar (Desktop) / Bottom-Up iOS Sheet (Mobile) */}
      <aside
        className={`sidebar ${!desktopSidebarOpen ? 'collapsed' : ''} ${
          mobileDrawerOpen ? 'mobile-open' : ''
        }`}
        style={mobileDrawerOpen ? tripsSheetSwipe.panelStyle : undefined}
        aria-label="Trips and navigation"
        aria-hidden={anyModalOpen || undefined}
        inert={anyModalOpen || undefined}
      >
        <div
          className="sidebar-sheet-handle sheet-drag-zone"
          {...tripsSheetSwipe.handleTouchProps}
        >
          <div className="sidebar-grabber" />
          <div className="sidebar-header">
            <div className="brand-lockup">
              <BrandMark size={26} variant="glyph" />
              <span className="brand-name">Itinerant</span>
            </div>
            <button
              type="button"
              className="icon-btn icon-btn-subtle sidebar-mobile-close"
              onClick={() => {
                setMobileDrawerOpen(false);
                if (window.innerWidth > 899) setDesktopSidebarOpen(false);
              }}
              aria-label="Close trips menu"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="sidebar-actions-row">
          <button
            type="button"
            className="btn btn-primary sidebar-action-primary"
            onClick={() => {
              setMobileDrawerOpen(false);
              setTripModalState({ open: true });
            }}
          >
            <Plus size={15} />
            <span>New Trip</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary sidebar-action-secondary"
            onClick={() => {
              setMobileDrawerOpen(false);
              setImportOpen(true);
            }}
          >
            <FileInput size={14} />
            <span>Import</span>
          </button>
        </div>

        <nav
          className="sidebar-trips"
          aria-label="Saved trips"
          {...(mobileDrawerOpen ? tripsSheetSwipe.bodyTouchProps : {})}
        >
          {groupedTrips.active.length > 0 && (
            <div className="sidebar-trip-group">
              <div className="sidebar-group-heading">
                <span className="sidebar-group-label">
                  <span>Active</span>
                  <span className="sidebar-group-count tabular">
                    {groupedTrips.active.length}
                  </span>
                </span>
              </div>
              {groupedTrips.active.map((trip) => (
                <SidebarTripRow
                  key={trip.id}
                  trip={trip}
                  isActive={!isReadOnlyShare && activeTrip?.id === trip.id}
                  accentColor={getAccentCssVar(trip.accent)}
                  menuOpen={sidebarMenuTripId === trip.id}
                  swipeOpen={sidebarSwipeTripId === trip.id}
                  onSetMenuOpen={setSidebarMenuTripId}
                  onSetSwipeOpen={setSidebarSwipeTripId}
                  onSelect={handleSelectOwnTrip}
                  onEdit={(t) => {
                    setMobileDrawerOpen(false);
                    setTripModalState({ open: true, trip: t });
                  }}
                  onDuplicate={handleDuplicateTrip}
                  onShare={(t) => void handleQuickShareTrip(t)}
                  onExportIcs={(t) => {
                    downloadTripIcs(t);
                    showToast(`Exported “${t.title}” to Calendar (.ics)`);
                  }}
                  onDelete={handleDeleteTrip}
                />
              ))}
            </div>
          )}

          {groupedTrips.upcoming.length > 0 && (
            <div className="sidebar-trip-group">
              <button
                type="button"
                className="sidebar-group-toggle"
                aria-expanded={!upcomingCollapsed}
                onClick={() => setUpcomingCollapsed((v) => !v)}
              >
                <span className="sidebar-group-label">
                  <span>Upcoming</span>
                  <span className="sidebar-group-count tabular">
                    {groupedTrips.upcoming.length}
                  </span>
                </span>
                <ChevronDown
                  size={13}
                  className={`sidebar-group-chevron ${upcomingCollapsed ? 'collapsed' : ''}`}
                />
              </button>
              {!upcomingCollapsed &&
                groupedTrips.upcoming.map((trip) => (
                  <SidebarTripRow
                    key={trip.id}
                    trip={trip}
                    isActive={!isReadOnlyShare && activeTrip?.id === trip.id}
                    accentColor={getAccentCssVar(trip.accent)}
                    menuOpen={sidebarMenuTripId === trip.id}
                    swipeOpen={sidebarSwipeTripId === trip.id}
                    onSetMenuOpen={setSidebarMenuTripId}
                    onSetSwipeOpen={setSidebarSwipeTripId}
                    onSelect={handleSelectOwnTrip}
                    onEdit={(t) => {
                      setMobileDrawerOpen(false);
                      setTripModalState({ open: true, trip: t });
                    }}
                    onDuplicate={handleDuplicateTrip}
                    onShare={(t) => void handleQuickShareTrip(t)}
                    onExportIcs={(t) => {
                      downloadTripIcs(t);
                      showToast(`Exported “${t.title}” to Calendar (.ics)`);
                    }}
                    onDelete={handleDeleteTrip}
                  />
                ))}
            </div>
          )}

          {groupedTrips.past.length > 0 && (
            <div className="sidebar-trip-group">
              <button
                type="button"
                className="sidebar-group-toggle"
                aria-expanded={!pastCollapsed}
                onClick={() => setPastCollapsed((v) => !v)}
              >
                <span className="sidebar-group-label">
                  <span>Past</span>
                  <span className="sidebar-group-count tabular">
                    {groupedTrips.past.length}
                  </span>
                </span>
                <ChevronDown
                  size={13}
                  className={`sidebar-group-chevron ${pastCollapsed ? 'collapsed' : ''}`}
                />
              </button>
              {!pastCollapsed &&
                groupedTrips.past.map((trip) => (
                  <SidebarTripRow
                    key={trip.id}
                    trip={trip}
                    isActive={!isReadOnlyShare && activeTrip?.id === trip.id}
                    accentColor={getAccentCssVar(trip.accent)}
                    menuOpen={sidebarMenuTripId === trip.id}
                    swipeOpen={sidebarSwipeTripId === trip.id}
                    onSetMenuOpen={setSidebarMenuTripId}
                    onSetSwipeOpen={setSidebarSwipeTripId}
                    onSelect={handleSelectOwnTrip}
                    onEdit={(t) => {
                      setMobileDrawerOpen(false);
                      setTripModalState({ open: true, trip: t });
                    }}
                    onDuplicate={handleDuplicateTrip}
                    onShare={(t) => void handleQuickShareTrip(t)}
                    onExportIcs={(t) => {
                      downloadTripIcs(t);
                      showToast(`Exported “${t.title}” to Calendar (.ics)`);
                    }}
                    onDelete={handleDeleteTrip}
                  />
                ))}
            </div>
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => {
              setSettingsModal({ open: true, authMode: 'signin' });
              setMobileDrawerOpen(false);
            }}
          >
            <Settings size={16} />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
                textAlign: 'left',
              }}
            >
              {!isOnline
                ? 'Offline · Settings'
                : user
                  ? user.email
                  : 'Account & Settings'}
            </span>
            {syncAlertDotColor && (
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: syncAlertDotColor,
                  flexShrink: 0,
                }}
                title={
                  !isOnline
                    ? 'Offline — changes save locally and sync automatically once back online'
                    : `${pendingSyncCount} unsynced ${
                        pendingSyncCount === 1 ? 'change' : 'changes'
                      }`
                }
              />
            )}
          </button>

          {!isStandalone && (
            <button
              type="button"
              className="sidebar-action-btn"
              onClick={handlePromptInstall}
            >
              <Smartphone size={16} />
              <span>
                {!installPrompt && isInstalledOnDevice ? 'App Installed' : 'Install App'}
              </span>
            </button>
          )}

          <div className="theme-segment" role="group" aria-label="Color theme">
            <button
              type="button"
              className={settings.theme === 'light' ? 'active' : ''}
              onClick={() => setSettings((s) => ({ ...s, theme: 'light' }))}
              title="Light mode"
            >
              <Sun size={13} />
              <span>Light</span>
            </button>
            <button
              type="button"
              className={settings.theme === 'dark' ? 'active' : ''}
              onClick={() => setSettings((s) => ({ ...s, theme: 'dark' }))}
              title="Dark mode"
            >
              <Moon size={13} />
              <span>Dark</span>
            </button>
            <button
              type="button"
              className={settings.theme === 'system' ? 'active' : ''}
              onClick={() => setSettings((s) => ({ ...s, theme: 'system' }))}
              title="System theme"
            >
              <Monitor size={13} />
              <span>Auto</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div
        className={`main-area ${isFullBleedActive ? 'trip-themed' : ''}`.trim()}
        style={
          isFullBleedActive && activePalette
            ? ({
                '--trip-bg': activePalette.bg,
                '--trip-bg-deep': activePalette.bgDeep,
              } as React.CSSProperties)
            : undefined
        }
        aria-hidden={anyModalOpen || mobileDrawerOpen || undefined}
        inert={anyModalOpen || mobileDrawerOpen || undefined}
      >

        {/* Desktop Single-Row Floating Liquid Glass Toolbar (Left · Center · Right, uniform 38px height) */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="glass-icon-btn"
              onClick={handleToggleSidebar}
              aria-label="Toggle sidebar"
              title="Toggle sidebar"
            >
              <PanelLeft size={18} strokeWidth={2.25} />
            </button>

            {activeTrip && desktopLayout === 'map' && (
              <button
                type="button"
                className="floating-pill-btn desktop-map-trip-pill"
                onClick={() => setDesktopLayout('split')}
                title="Show itinerary beside map"
              >
                <span
                  className="trip-dot"
                  style={{ background: getAccentCssVar(activeTrip.accent) }}
                  aria-hidden="true"
                />
                <span>{activeTrip.title}</span>
              </button>
            )}

            {activeTrip && tripDates.length > 1 && (
              <DayJumpMenu
                tripDates={tripDates}
                selectedDay={selectedDay}
                todayIso={todayIso}
                items={activeTrip.items}
                allowAll={true}
                floating={true}
                onSelectDay={handleSelectDay}
              />
            )}
          </div>

          {/* Centered Liquid Glass Spatial Switcher (Agenda · Split · Map) */}
          <div className="topbar-center">
            <div className="segmented-control topbar-desktop-nav" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={desktopLayout === 'agenda'}
                className={desktopLayout === 'agenda' ? 'active' : ''}
                onClick={() => setDesktopLayout('agenda')}
              >
                <CalendarDays size={15} strokeWidth={2.2} />
                <span>Agenda</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={desktopLayout === 'split'}
                className={desktopLayout === 'split' ? 'active' : ''}
                onClick={() => {
                  setMapReady(true);
                  setDesktopLayout('split');
                }}
              >
                <Columns2 size={15} strokeWidth={2.2} />
                <span>Split</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={desktopLayout === 'map'}
                className={desktopLayout === 'map' ? 'active' : ''}
                onClick={() => {
                  setMapReady(true);
                  setDesktopLayout('map');
                }}
              >
                <MapIcon size={15} strokeWidth={2.2} />
                <span>Map</span>
              </button>
            </div>
          </div>

          <div className="topbar-right topbar-desktop-only">
            <div className="topbar-glass-group">
              {activeTrip &&
                (!isReadOnlyShare ||
                  (activeTrip.documents && activeTrip.documents.length > 0)) && (
                  <button
                    type="button"
                    className="topbar-glass-btn"
                    onClick={() => setTripDocsOpen(true)}
                    aria-label="Trip passes and documents"
                    title={
                      activeTrip.documents && activeTrip.documents.length > 0
                        ? `Passes & Docs (${activeTrip.documents.length})`
                        : 'Passes & Docs'
                    }
                  >
                    <Paperclip size={17} strokeWidth={2.25} />
                    {activeTrip.documents && activeTrip.documents.length > 0 && (
                      <span className="toolbar-icon-dot" aria-hidden="true" />
                    )}
                  </button>
                )}
              {activeTrip && (
                <button
                  type="button"
                  className="topbar-glass-btn"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search trips and stops"
                  title="Search (⌘K or /)"
                >
                  <Search size={17} strokeWidth={2.25} />
                </button>
              )}
              <button
                type="button"
                className="topbar-glass-btn"
                onClick={() => void handleManualRefresh()}
                aria-label="Refresh and sync"
                title="Refresh & Sync"
                disabled={refreshing || syncing}
              >
                <RefreshCw
                  size={17}
                  strokeWidth={2.25}
                  className={refreshing || syncing ? 'spin' : ''}
                />
              </button>
              {activeTrip && !isReadOnlyShare && (
                <button
                  type="button"
                  className="topbar-glass-btn"
                  onClick={() => void handleQuickShareActiveTrip()}
                  aria-label="Copy live share link"
                  title="Copy Live Share Link"
                >
                  <Share2 size={17} strokeWidth={2.25} />
                </button>
              )}
              <button
                type="button"
                className="topbar-glass-btn"
                onClick={() => setSettingsModal({ open: true })}
                aria-label="Settings and account"
                title="Settings & Account"
              >
                <Settings size={17} strokeWidth={2.25} />
              </button>
            </div>
          </div>
        </header>

        {/* Mobile-only Scroll-Linked Floating Trip Title Capsule (only when at Full Agenda detent) */}
        {activeTrip && mobileDetent === 'full' && sheetDragY === null && (() => {
          const floatingDayNum =
            selectedDay !== 'all'
              ? Math.max(1, tripDates.indexOf(selectedDay) + 1)
              : scrolledDayNum;
          return (
            <button
              type="button"
              className={`mobile-floating-title ${heroTitleHidden ? 'visible' : ''}`}
              style={{
                color: isFullBleedActive
                  ? '#FFFFFF'
                  : getAccentCssVar(activeTrip.accent),
              }}
              onClick={() =>
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
              }
              aria-label={`Scroll to top of ${activeTrip.title}`}
            >
              <span className="mobile-floating-title-name">{activeTrip.title}</span>
              {floatingDayNum && tripDates.length > 1 && (
                <span className="mobile-floating-title-day tabular">
                  · Day {floatingDayNum}
                </span>
              )}
            </button>
          );
        })()}

        {/* Workspace Content */}
        {!activeTrip ? (
          <main ref={scrollContainerRef} className="workspace-scroll">
            <div className="workspace-inner" style={{ paddingTop: 28 }}>
              <div className="mobile-empty-settings-row">
                <button
                  type="button"
                  className="mobile-settings-btn"
                  aria-label="Settings and account"
                  onClick={() => setSettingsModal({ open: true })}
                >
                  <Settings size={17} strokeWidth={2.25} />
                  {syncAlertDotColor && (
                    <span
                      className="mobile-settings-dot"
                      style={{ background: syncAlertDotColor }}
                    />
                  )}
                </button>
              </div>

              {!authReady || (Boolean(user) && syncing) ? (
                <div className="skeleton-trip" aria-busy="true" aria-label="Loading your trips">
                  <div className="skeleton-bar skeleton-title" />
                  <div className="skeleton-bar skeleton-sub" />
                  <div className="skeleton-day-group">
                    <div className="skeleton-bar skeleton-kicker" />
                    <div className="skeleton-bar skeleton-heading" />
                    <div className="skeleton-row">
                      <div className="skeleton-bar skeleton-time" />
                      <div className="skeleton-row-lines">
                        <div className="skeleton-bar skeleton-line-lg" />
                        <div className="skeleton-bar skeleton-line-sm" />
                      </div>
                    </div>
                    <div className="skeleton-row">
                      <div className="skeleton-bar skeleton-time" />
                      <div className="skeleton-row-lines">
                        <div className="skeleton-bar skeleton-line-md" />
                        <div className="skeleton-bar skeleton-line-sm" />
                      </div>
                    </div>
                  </div>
                </div>
              ) : authReady && !user && !onboarded && !incomingSharedTrip ? (
                <div className="welcome-onboarding">
                  <BrandMark size={46} />
                  <h1 className="trip-title" style={{ marginTop: 22 }}>
                    Welcome to Itinerant
                  </h1>
                  <p className="trip-notes-line">
                    Plan your trips, map every stop, and forward flight or hotel
                    confirmations — synced across your iPhone and computer.
                  </p>

                  <div className="welcome-highlights">
                    <div className="welcome-highlight-row">
                      <Cloud size={17} strokeWidth={2} />
                      <span>
                        <strong>Syncs everywhere</strong> — works offline in Airplane Mode
                      </span>
                    </div>
                    <div className="welcome-highlight-row">
                      <Mail size={17} strokeWidth={2} />
                      <span>
                        <strong>Forward confirmations</strong> or drop in a PDF itinerary
                      </span>
                    </div>
                    <div className="welcome-highlight-row">
                      <MapPin size={17} strokeWidth={2} />
                      <span>
                        <strong>One-tap directions</strong> in Google Maps or Apple Maps
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 10,
                      marginTop: 28,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        saveOnboarded();
                        setOnboarded(true);
                        setSettingsModal({ open: true, authMode: 'signup' });
                      }}
                    >
                      Create Free Account
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        saveOnboarded();
                        setOnboarded(true);
                        setSettingsModal({ open: true, authMode: 'signin' });
                      }}
                    >
                      Sign In
                    </button>
                  </div>

                  <div style={{ marginTop: 16 }}>
                    <button
                      type="button"
                      className="inline-link"
                      onClick={() => {
                        saveOnboarded();
                        setOnboarded(true);
                      }}
                    >
                      Continue without an account
                    </button>
                  </div>

                  {!isStandalone && isIOSDevice() && (
                    <p className="welcome-ios-tip">
                      <Smartphone size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>
                        Using iPhone Safari? Tap <strong>Share</strong> →{' '}
                        <strong>Add to Home Screen</strong> for the full-screen app.
                      </span>
                    </p>
                  )}
                </div>
              ) : (
                <div style={{ paddingTop: 32 }}>
                  <BrandMark size={44} />
                  <h1 className="trip-title" style={{ marginTop: 22 }}>
                    Let&apos;s Plan Something!
                  </h1>
                  <p className="trip-notes-line">
                    Add a flight, train, or reservation to get started—or create a new trip.
                  </p>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 10,
                      marginTop: 28,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setTripModalState({ open: true })}
                    >
                      <Plus size={16} />
                      Add a Trip
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        setCreatingItemDefaults({ date: defaultAddDate })
                      }
                    >
                      Add Flight or Reservation
                    </button>
                  </div>
                </div>
              )}
            </div>
          </main>
        ) : (
          <div
            className={`unified-stage layout-${desktopLayout} detent-${mobileDetent} ${
              sheetDragY !== null ? 'is-sheet-dragging' : ''
            }`.trim()}
          >
            {/* Always-Behind Live Map (Mobile backdrop / Desktop Split right pane / Full Map) */}
            <div className="unified-map-pane">
              {mapReady && (isMobileViewport || desktopLayout !== 'agenda') ? (
                <Suspense
                  fallback={
                    <div
                      className="map-canvas-wrap"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <div className="loading-inline-state">
                        <Loader2 size={18} strokeWidth={2} className="spin" />
                        <span>Loading map…</span>
                      </div>
                    </div>
                  }
                >
                  <MapView
                    tripDates={tripDates}
                    selectedDay={selectedDay}
                    todayIso={todayIso}
                    onSelectDay={handleSelectDay}
                    items={activeTrip.items}
                    resolvedTheme={resolvedTheme}
                    settings={settings}
                    desktopLayout={desktopLayout}
                    mobileDetent={mobileDetent}
                    highlightedItemId={hoveredItemId || selectedPinItemId}
                    onSelectPinItem={handleSelectPinFromMap}
                    onOpenItemDetail={setViewingItem}
                    onOpenSettings={() => setSettingsModal({ open: true })}
                    syncDotColor={syncAlertDotColor}
                    onUpdateItemCoords={handleUpdateItemCoords}
                  />
                </Suspense>
              ) : null}
            </div>

            {/* Draggable Flighty Agenda Sheet (Mobile) / Left Editorial Column (Desktop) */}
            <section
              className={`agenda-sheet-pane detent-${mobileDetent} ${
                isMobileColorTrip ? 'trip-themed' : ''
              } ${sheetDragY !== null ? 'is-dragging' : ''}`.trim()}
              style={
                {
                  ...(isMobileColorTrip && activePalette
                    ? {
                        '--trip-bg': activePalette.bg,
                        '--trip-bg-deep': activePalette.bgDeep,
                      }
                    : {}),
                  ...(isMobileViewport && sheetDragY !== null
                    ? { transform: `translate3d(0, ${sheetDragY}px, 0)` }
                    : {}),
                } as React.CSSProperties
              }
            >
              {/* Mobile-only top grabber & tucked Trip Footer (when at 'map' detent) */}
              <div
                className="mobile-sheet-drag-zone"
                onTouchStart={(e) => handleSheetTouchStart(e, 'handle')}
                onTouchMove={handleSheetTouchMove}
                onTouchEnd={handleSheetTouchEnd}
                onTouchCancel={handleSheetTouchEnd}
                onClick={() => {
                  if (!isMobileViewport) return;
                  if (mobileDetent === 'map') {
                    setMobileDetent('half');
                  } else if (mobileDetent === 'full') {
                    setMapReady(true);
                    setMobileDetent('peek');
                  }
                }}
              >
                <div className="mobile-sheet-grabber" aria-hidden="true" />
                {mobileDetent === 'map' && (
                  <div className="mobile-tucked-trip-bar">
                    <div className="mobile-tucked-trip-text">
                      <span className="mobile-tucked-trip-title">
                        {activeTrip.title}
                      </span>
                      <span className="mobile-tucked-trip-sub tabular">
                        {selectedDay === 'all'
                          ? `${formatDateRange(activeTrip.startDate, activeTrip.endDate)} · ${activeTrip.items.length} ${
                              activeTrip.items.length === 1 ? 'stop' : 'stops'
                            }`
                          : `Day ${Math.max(1, tripDates.indexOf(selectedDay) + 1)} · ${formatDayHeading(selectedDay).compact}`}
                      </span>
                    </div>
                    <ChevronUp size={18} strokeWidth={2.2} style={{ opacity: 0.72, flexShrink: 0 }} />
                  </div>
                )}
              </div>

              <main
                ref={scrollContainerRef}
                className="workspace-scroll"
                onScroll={handleWorkspaceScroll}
                onTouchStart={(e) => handleSheetTouchStart(e, 'body')}
                onTouchMove={handleSheetTouchMove}
                onTouchEnd={handleSheetTouchEnd}
                onTouchCancel={handleSheetTouchEnd}
              >
                <div
                  className="workspace-inner"
                  style={
                    {
                      '--trip-accent': getAccentCssVar(activeTrip.accent),
                    } as React.CSSProperties
                  }
                >
                  {/* Clean Swiss Trip Header: Title (accent) + quiet Edit → Location → Dates → Status */}
                  <header className="trip-hero">
                    <div className="trip-title-row">
                      <div className="trip-title-with-edit">
                        <h1
                          className="trip-title"
                          style={{
                            color: isMobileColorTrip
                              ? '#FFFFFF'
                              : getAccentCssVar(activeTrip.accent),
                          }}
                        >
                          {activeTrip.title}
                        </h1>
                        {!isReadOnlyShare && (
                          <button
                            type="button"
                            className="icon-btn trip-edit-btn"
                            aria-label="Edit trip"
                            title="Edit trip"
                            onClick={() =>
                              setTripModalState({ open: true, trip: activeTrip })
                            }
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                      </div>

                      {/* Mobile-only uniform top-right utility row: Passes + Search (6+ stops) + Settings */}
                      <div className="mobile-hero-actions">
                        {(!isReadOnlyShare ||
                          (activeTrip.documents &&
                            activeTrip.documents.length > 0)) && (
                          <button
                            type="button"
                            className="mobile-settings-btn"
                            aria-label="Trip passes and documents"
                            onClick={() => setTripDocsOpen(true)}
                          >
                            <Paperclip size={17} strokeWidth={2.25} />
                            {activeTrip.documents &&
                              activeTrip.documents.length > 0 && (
                                <span
                                  className="toolbar-icon-dot"
                                  aria-hidden="true"
                                />
                              )}
                          </button>
                        )}
                        {activeTrip.items.length >= 6 && (
                          <button
                            type="button"
                            className="mobile-settings-btn"
                            aria-label="Search itinerary"
                            onClick={() => setSearchOpen(true)}
                          >
                            <Search size={17} strokeWidth={2.25} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="mobile-settings-btn"
                          aria-label="Settings and account"
                          onClick={() => setSettingsModal({ open: true })}
                        >
                          <Settings size={17} strokeWidth={2.25} />
                          {syncAlertDotColor && (
                            <span
                              className="mobile-settings-dot"
                              style={{ background: syncAlertDotColor }}
                            />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="trip-meta-stack">
                      {activeTrip.destination &&
                        activeTrip.destination.toLowerCase() !==
                          activeTrip.title.toLowerCase() && (
                          <div className="trip-destination">
                            {activeTrip.destination}
                          </div>
                        )}

                      <div className="trip-dates-line tabular">
                        {formatDateRange(activeTrip.startDate, activeTrip.endDate)}
                      </div>

                      {(() => {
                        const status = getTripStatus(
                          activeTrip.startDate,
                          activeTrip.endDate,
                          tripDates.length,
                          todayIso
                        );
                        return (
                          <div className="trip-status-row tabular">
                            {status.progress !== undefined && (
                              <span
                                className="trip-progress-track"
                                aria-hidden="true"
                              >
                                <span
                                  className="trip-progress-fill"
                                  style={{
                                    width: `${Math.round(status.progress * 100)}%`,
                                  }}
                                />
                              </span>
                            )}
                            <span>{status.label}</span>
                            {destinationLocalTime && (
                              <>
                                <span
                                  className="trip-localtime-dot"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span
                                  className="trip-localtime-glance tabular"
                                  title={`Current local time in ${destinationLocalTime.placeLabel}`}
                                >
                                  <Clock size={12} strokeWidth={2} />
                                  <span>
                                    {destinationLocalTime.placeLabel}{' '}
                                    {destinationLocalTime.timeText} (
                                    {destinationLocalTime.diffLabel})
                                  </span>
                                </span>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {activeTrip.notes && (
                      <p className="trip-notes-line">{activeTrip.notes}</p>
                    )}
                  </header>

                  {/* Mobile-only Day Pill inside Agenda (when at full detent; on map detents, floating Day pill sits over the map) */}
                  {tripDates.length > 1 && mobileDetent === 'full' && (
                    <div className="day-controls-bar mobile-only-bar">
                      <DayJumpMenu
                        tripDates={tripDates}
                        selectedDay={selectedDay}
                        todayIso={todayIso}
                        items={activeTrip.items}
                        allowAll={true}
                        onSelectDay={handleSelectDay}
                      />
                    </div>
                  )}

                  <AgendaView
                    tripDates={tripDates}
                    selectedDay={selectedDay}
                    todayIso={todayIso}
                    nowTick={nowTick}
                    items={activeTrip.items}
                    settings={settings}
                    readOnly={isReadOnlyShare}
                    highlightedItemId={selectedPinItemId}
                    onHoverItem={
                      !isMobileViewport && desktopLayout === 'split'
                        ? setHoveredItemId
                        : undefined
                    }
                    onSelectDay={handleSelectDay}
                    onSelectItem={setViewingItem}
                    onEditItem={isReadOnlyShare ? undefined : setEditingItem}
                    onDuplicateItem={
                      isReadOnlyShare ? undefined : handleDuplicateItem
                    }
                    onMoveItemToDay={
                      isReadOnlyShare ? undefined : handleMoveItemToDay
                    }
                    onReorderItem={
                      isReadOnlyShare ? undefined : handleReorderItem
                    }
                    onDeleteItem={
                      isReadOnlyShare ? undefined : handleDeleteItem
                    }
                    onCopyCode={handleCopyCode}
                    onToast={showToast}
                    tripTitle={activeTrip.title}
                    onQuickPreviewAttachment={(item) => {
                      if (item.attachments && item.attachments.length > 0) {
                        setQuickPreviewAttachments(item.attachments);
                      }
                    }}
                    onAddForDay={(date) => setCreatingItemDefaults({ date })}
                  />
                </div>
              </main>
            </section>
          </div>
        )}

        {/* Desktop Floating Circular "+" Button (hidden in live read-only share mode) */}
        {activeTrip && !isReadOnlyShare && (
          <button
            type="button"
            className={`desktop-fab ${
              desktopLayout !== 'agenda' ? 'in-map' : ''
            }`.trim()}
            aria-label="Add to itinerary"
            title="Add to itinerary"
            onClick={() => setCreatingItemDefaults({ date: defaultAddDate })}
          >
            <Plus size={20} strokeWidth={2.5} />
          </button>
        )}

        {/* Native iOS 26 Liquid Glass Minimal Bottom Controls: Trips + Map/List Toggle + "+" FAB (Mobile < 900px) */}
        <div
          key={`dock-${activeTrip?.id || 'none'}-${activeTrip?.accent || 'neutral'}-${isMobileColorTrip ? 'color' : 'flat'}`}
          className={`mobile-floating-dock-wrap ${
            isMobileColorTrip ? 'dock-on-jewel' : ''
          }`.trim()}
          style={
            isMobileColorTrip && activePalette
              ? ({ '--trip-bg': activePalette.bg } as React.CSSProperties)
              : undefined
          }
        >
          <nav
            className="mobile-floating-dock mobile-floating-dock-compact"
            aria-label="Mobile view navigation"
          >
            <button
              type="button"
              className={`mobile-dock-btn ${mobileDrawerOpen ? 'active' : ''}`}
              aria-expanded={mobileDrawerOpen}
              onClick={() => setMobileDrawerOpen((v) => !v)}
            >
              <Luggage size={18} strokeWidth={mobileDrawerOpen ? 2.35 : 2.05} />
              <span>Trips</span>
            </button>

            <button
              type="button"
              className={`mobile-dock-btn ${
                !mobileDrawerOpen && mobileDetent !== 'full' ? 'active' : ''
              }`}
              onClick={() => {
                setMobileDrawerOpen(false);
                setMapReady(true);
                setMobileDetent((curr) => (curr === 'full' ? 'half' : 'full'));
              }}
            >
              {mobileDetent === 'full' ? (
                <>
                  <MapIcon size={18} strokeWidth={2.15} />
                  <span>Map</span>
                </>
              ) : (
                <>
                  <List size={18} strokeWidth={2.35} />
                  <span>List</span>
                </>
              )}
            </button>
          </nav>

          {!isReadOnlyShare && (
            <button
              type="button"
              className="mobile-fab"
              aria-label="Add to itinerary"
              onClick={() => {
                setMobileDrawerOpen(false);
                setCreatingItemDefaults({ date: defaultAddDate });
              }}
            >
              <Plus size={20} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>

      <Suspense fallback={null}>
        {/* Read-only Detail Sheet (Overview → Detail → Edit) */}
        {viewingItem && !editingItem && activeTrip && (
          <ItemDetailModal
          item={viewingItem}
          tripId={activeTrip.id}
          tripTitle={activeTrip.title}
          userId={user?.id}
          settings={settings}
          readOnly={isReadOnlyShare}
          onEdit={(item) => {
            setViewingItem(null);
            setEditingItem(item);
          }}
          onDuplicate={isReadOnlyShare ? undefined : handleDuplicateItem}
          onUpdateAttachments={handleUpdateItemAttachments}
          onCopyCode={handleCopyCode}
          onToast={(msg) => showToast(msg)}
          onClose={() => setViewingItem(null)}
        />
      )}

      {/* 1-Tap Quick Ticket / Document Preview Lightbox from Agenda */}
      {quickPreviewAttachments && quickPreviewAttachments.length > 0 && (
        <DocumentLightbox
          attachments={quickPreviewAttachments}
          onToast={(msg) => showToast(msg)}
          onClose={() => setQuickPreviewAttachments(null)}
        />
      )}

      {/* Trip-Wide Passes & Documents Vault Sheet */}
      {tripDocsOpen && activeTrip && (
        <TripDocsModal
          trip={activeTrip}
          userId={user?.id}
          readOnly={isReadOnlyShare}
          onUpdateDocuments={handleUpdateTripDocuments}
          onToast={(msg) => showToast(msg)}
          onClose={() => setTripDocsOpen(false)}
        />
      )}

      {/* Instant Search / Quick-Jump Modal (⌘K / /) */}
      {searchOpen && (
        <SearchModal
          trips={trips}
          activeTrip={activeTrip}
          settings={settings}
          onSelectStop={(tripId, item) => {
            setSearchOpen(false);
            if (!isReadOnlyShare && activeTrip?.id !== tripId) {
              handleSelectOwnTrip(tripId);
            }
            setSelectedDay(item.date);
            setViewingItem(item);
          }}
          onSelectTrip={(tripId) => {
            setSearchOpen(false);
            handleSelectOwnTrip(tripId);
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* Add / Edit Stop Sheet */}
      {(editingItem || creatingItemDefaults) && (
        <ItemModal
          initialItem={editingItem || undefined}
          defaultDate={creatingItemDefaults?.date || defaultAddDate}
          defaultStartTime={creatingItemDefaults?.startTime ?? ''}
          tripDestination={activeTrip?.destination}
          settings={settings}
          onSave={handleSaveItem}
          onDelete={editingItem ? handleDeleteItem : undefined}
          onClose={() => {
            setEditingItem(null);
            setCreatingItemDefaults(null);
          }}
        />
      )}

      {/* Simplified PDF, Word, Email & Paste Import Sheet */}
      {importOpen && (
        <ImportModal
          defaultDate={defaultAddDate}
          activeTripTitle={activeTrip?.title || null}
          activeTripDestination={activeTrip?.destination || null}
          timeFormat={settings.timeFormat}
          forwardingAddress={
            profile ? getForwardingAddress(profile.inbound_token) : null
          }
          onOpenAccount={() => setSettingsModal({ open: true, authMode: 'signin' })}
          onCopyAddress={(addr) => handleCopyCode(addr)}
          onImportItems={handleImportItems}
          onImportAsNewTrip={handleImportAsNewTrip}
          onClose={() => setImportOpen(false)}
        />
      )}

      {/* New / Edit Trip Sheet */}
      {tripModalState.open && (
        <TripModal
          initialTrip={tripModalState.trip}
          canDelete={true}
          onSave={handleSaveTrip}
          onDelete={handleDeleteTrip}
          onClose={() => setTripModalState({ open: false })}
        />
      )}

      {/* Unified Settings, Account, Cloud Sync, Preferences & Backup Sheet */}
      {settingsModal.open && (
        <SettingsModal
          user={user}
          profile={profile}
          isOnline={isOnline}
          syncing={syncing}
          pendingSyncCount={pendingSyncCount}
          initialAuthMode={settingsModal.authMode}
          activeTrip={isReadOnlyShare ? null : activeTrip}
          allTrips={trips}
          settings={settings}
          isStandalone={isStandalone}
          canPromptInstall={Boolean(installPrompt)}
          isInstalledOnDevice={isInstalledOnDevice}
          focusInstall={Boolean(settingsModal.focusInstall)}
          onPromptInstall={handlePromptInstall}
          onSyncNow={() => {
            if (user) void pullCloudTrips(user.id);
          }}
          onUpdateSettings={(patch) =>
            setSettings((prev) => ({ ...prev, ...patch }))
          }
          onImportTrips={(incoming) => {
            const next = mergeImportedTrips(trips, incoming, 'merge');
            setTrips(next);
            if (incoming[0]) setActiveTripId(incoming[0].id);
          }}
          onToast={showToast}
          onClose={() => setSettingsModal({ open: false })}
        />
      )}
      </Suspense>

      {/* Floating Smoked Liquid Glass Pills — Live Read-Only Share, Snapshot Share & App Update */}
      {!toast && liveSharedTrip && (
        <div className="floating-banner" role="status">
          <span className="floating-banner-text">Live itinerary · Read-only</span>
          <div className="floating-banner-actions">
            <button
              type="button"
              className="floating-banner-cta"
              onClick={handleSaveLiveShareCopy}
            >
              Save Copy
            </button>
            <button
              type="button"
              className="floating-banner-dismiss"
              aria-label="Exit shared itinerary"
              title="Exit"
              onClick={clearLiveShareUrl}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {!toast && !liveSharedTrip && incomingSharedTrip && (
        <div className="floating-banner" role="status">
          <span className="floating-banner-text">
            Shared: <strong>{incomingSharedTrip.title}</strong>
          </span>
          <div className="floating-banner-actions">
            <button
              type="button"
              className="floating-banner-cta"
              onClick={() => handleAcceptSharedTrip('merge')}
            >
              Save
            </button>
            <button
              type="button"
              className="floating-banner-dismiss"
              aria-label="Dismiss shared trip"
              onClick={() => {
                setIncomingSharedTrip(null);
                clearShareHash();
              }}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {!toast && !liveSharedTrip && !incomingSharedTrip && updateReady && !updateDismissed && (
        <div className="floating-banner" role="status">
          <span className="floating-banner-text">Update ready</span>
          <div className="floating-banner-actions">
            <button
              type="button"
              className="floating-banner-cta"
              onClick={async () => {
                let reloaded = false;
                const doReload = () => {
                  if (reloaded) return;
                  reloaded = true;
                  window.location.reload();
                };
                try {
                  navigator.serviceWorker?.addEventListener(
                    'controllerchange',
                    doReload,
                    { once: true }
                  );
                  const reg = await navigator.serviceWorker?.getRegistration();
                  if (reg?.waiting) {
                    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                  }
                } catch {
                  // Ignore
                }
                window.setTimeout(doReload, 400);
              }}
            >
              Reload
            </button>
            <button
              type="button"
              className="floating-banner-dismiss"
              aria-label="Dismiss update notice"
              onClick={() => setUpdateDismissed(true)}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {!toast &&
        !liveSharedTrip &&
        !incomingSharedTrip &&
        !(updateReady && !updateDismissed) &&
        !isOnline &&
        !offlineDismissed && (
          <div className="floating-banner" role="status">
            <WifiOff size={14} style={{ color: '#ffd0c7', flexShrink: 0 }} />
            <span className="floating-banner-text">
              {pendingSyncCount > 0
                ? `Offline mode · ${pendingSyncCount} unsynced`
                : 'Offline mode'}
            </span>
            <button
              type="button"
              className="floating-banner-dismiss"
              aria-label="Dismiss offline notice"
              onClick={() => setOfflineDismissed(true)}
            >
              <X size={15} />
            </button>
          </div>
        )}

      {installInfoOpen && (() => {
        const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
        const isIOS = /iPhone|iPad|iPod/i.test(ua);
        const isEdge = /Edg\//i.test(ua);
        const isChromium = /Chrome|Chromium|Edg\//i.test(ua) && !isIOS;
        const appsUrl = isEdge ? 'edge://apps' : 'chrome://apps';
        const showAlreadyInstalled = !isIOS && (isInstalledOnDevice || isChromium);

        return (
          <div
            className="sheet-backdrop"
            onClick={() => setInstallInfoOpen(false)}
          >
            <div
              className="sheet-panel"
              style={{ maxWidth: 420 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="install-info-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-grabber" aria-hidden="true" />
              <div className="sheet-header">
                <h2 id="install-info-title" className="sheet-title">
                  {showAlreadyInstalled ? 'Already Installed' : 'Install Itinerant'}
                </h2>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setInstallInfoOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} strokeWidth={2} />
                </button>
              </div>
              <div
                className="sheet-body"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                {isIOS ? (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 'var(--type-body)',
                      color: 'var(--ink-secondary)',
                      lineHeight: 1.55,
                    }}
                  >
                    Tap Safari’s <strong>Share</strong> button at the bottom of your
                    screen, scroll down, and tap <strong>Add to Home Screen</strong> to
                    install the full-screen app.
                  </p>
                ) : showAlreadyInstalled ? (
                  <>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 'var(--type-body)',
                        color: 'var(--ink-primary)',
                        lineHeight: 1.55,
                      }}
                    >
                      This app is already installed on this computer.
                    </p>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 'var(--type-subhead)',
                        color: 'var(--ink-secondary)',
                        lineHeight: 1.55,
                      }}
                    >
                      Click the <strong>Open in app</strong> icon on the right side of
                      your browser’s address bar to launch it. If you deleted the
                      desktop shortcut and want to reinstall it, open{' '}
                      <code>{appsUrl}</code>, uninstall Itinerant, and refresh this page.
                    </p>
                  </>
                ) : (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 'var(--type-body)',
                      color: 'var(--ink-secondary)',
                      lineHeight: 1.55,
                    }}
                  >
                    To install Itinerant as a desktop app, open this site in{' '}
                    <strong>Chrome</strong>, <strong>Edge</strong>, or{' '}
                    <strong>Safari</strong> (File → Add to Dock).
                  </p>
                )}
              </div>
              <div className="sheet-footer" style={{ justifyContent: 'flex-end' }}>
                {showAlreadyInstalled && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(appsUrl).catch(() => undefined);
                      showToast(`Copied ${appsUrl} — paste into address bar`);
                    }}
                  >
                    Copy {appsUrl}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setInstallInfoOpen(false)}
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action-btn"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default App;
