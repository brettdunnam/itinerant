import React, { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, MapPin, Trash2, X } from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItemCategory,
  type ItineraryItem,
} from '../types';
import {
  createId,
  formatDayDelta,
  formatDayHeading,
  formatTimezoneAwareDuration,
} from '../lib/dates';
import {
  geocodeAddress,
  getDirectionsUrl,
  openDirections,
  searchLocalPlaces,
  searchRemoteAddresses,
  type PlaceSuggestion,
} from '../lib/maps';
import {
  findAirportByCode,
  formatHubDisplay,
  resolveItemTransitTimezones,
  searchTransitHubs,
} from '../data/transitHubs';
import { CategoryGlyph } from './GeometricMark';

interface ItemModalProps {
  initialItem?: ItineraryItem;
  defaultDate: string;
  defaultStartTime?: string;
  tripDestination?: string;
  settings: AppSettings;
  onSave: (item: ItineraryItem) => void;
  onDelete?: (itemId: string) => void;
  onClose: () => void;
}

const CATEGORIES: ItemCategory[] = [
  'flight',
  'train',
  'bus',
  'car',
  'stay',
  'dining',
  'ticket',
  'activity',
];

export const ItemModal: React.FC<ItemModalProps> = ({
  initialItem,
  defaultDate,
  defaultStartTime = '10:00',
  tripDestination,
  settings,
  onSave,
  onDelete,
  onClose,
}) => {
  const parseRouteFromTitle = (t?: string): [string, string] => {
    if (!t) return ['', ''];
    const parts = t.split(/\s*(?:→|->)\s*/);
    return parts.length === 2 ? [parts[0].trim(), parts[1].trim()] : ['', ''];
  };

  const [initDep, initDest] = parseRouteFromTitle(initialItem?.title);

  const [category, setCategory] = useState<ItemCategory>(
    initialItem?.category || 'activity'
  );
  const [departureCity, setDepartureCity] = useState(
    initialItem?.location?.name || initDep
  );
  const [destinationCity, setDestinationCity] = useState(
    initialItem?.arrivalLocation?.name || initDest
  );
  const [selectedDepPlace, setSelectedDepPlace] = useState<PlaceSuggestion | null>(null);
  const [selectedDestPlace, setSelectedDestPlace] = useState<PlaceSuggestion | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<'dep' | 'dest' | 'addr' | null>(
    null
  );
  const [remoteSuggestions, setRemoteSuggestions] = useState<PlaceSuggestion[]>([]);
  const [title, setTitle] = useState(initialItem?.title || '');
  const [subtitle, setSubtitle] = useState(initialItem?.subtitle || '');
  const [date, setDate] = useState(initialItem?.date || defaultDate);
  const [endDate, setEndDate] = useState(
    initialItem?.endDate || initialItem?.date || defaultDate
  );
  const [endDateManual, setEndDateManual] = useState(Boolean(initialItem?.endDate));
  const [startTime, setStartTime] = useState(initialItem?.startTime || defaultStartTime);
  const [endTime, setEndTime] = useState(initialItem?.endTime || '');
  const [address, setAddress] = useState(initialItem?.location?.address || '');
  const [lat, setLat] = useState<number | undefined>(initialItem?.location?.lat);
  const [lng, setLng] = useState<number | undefined>(initialItem?.location?.lng);
  const [confirmationCode, setConfirmationCode] = useState(
    initialItem?.confirmationCode || ''
  );
  const [gateOrPlatform, setGateOrPlatform] = useState(
    initialItem?.gateOrPlatform || ''
  );
  const [seat, setSeat] = useState(initialItem?.seat || '');
  const [notes, setNotes] = useState(initialItem?.notes || '');
  const [isRentalCar, setIsRentalCar] = useState(
    Boolean(
      initialItem?.category === 'car' &&
        (initialItem.confirmationCode || initialItem.subtitle)
    )
  );
  const [showMoreDetails, setShowMoreDetails] = useState(
    Boolean(
      initialItem?.confirmationCode ||
        initialItem?.gateOrPlatform ||
        initialItem?.seat ||
        initialItem?.notes
    )
  );
  const [locating, setLocating] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const isMultiDayTransit =
    category === 'flight' || category === 'train' || category === 'bus';

  // Smart timezone-aware auto-detection of +1 day arrival for international & overnight flights/transit
  const draftTzPair = isMultiDayTransit
    ? resolveItemTransitTimezones({
        id: 'draft',
        date,
        startTime,
        category,
        title: `${departureCity} → ${destinationCity}`,
        location: {
          name: departureCity,
          address: selectedDepPlace?.address || departureCity,
          lat: selectedDepPlace?.lat ?? lat,
          lng: selectedDepPlace?.lng ?? lng,
        },
        arrivalLocation: {
          name: destinationCity,
          address: selectedDestPlace?.address || destinationCity,
          lat: selectedDestPlace?.lat,
          lng: selectedDestPlace?.lng,
        },
      })
    : {};

  useEffect(() => {
    if (!isMultiDayTransit || endDateManual) return;
    if (!endTime) {
      setEndDate(date);
      return;
    }
    const inferred = formatTimezoneAwareDuration(
      date,
      startTime,
      endTime,
      draftTzPair.depTz,
      draftTzPair.arrTz,
      undefined,
      true
    );
    setEndDate(inferred.resolvedEndDate);
  }, [
    isMultiDayTransit,
    endDateManual,
    date,
    startTime,
    endTime,
    draftTzPair.depTz,
    draftTzPair.arrTz,
  ]);

  const draftTiming =
    isMultiDayTransit && endTime
      ? formatTimezoneAwareDuration(
          date,
          startTime,
          endTime,
          draftTzPair.depTz,
          draftTzPair.arrTz,
          endDate || date,
          true
        )
      : null;

  // Live debounced street-address & place autocomplete for Address, Car, Train, and Bus fields
  const activeQuery =
    activeDropdown === 'dep'
      ? departureCity
      : activeDropdown === 'dest'
        ? destinationCity
        : activeDropdown === 'addr'
          ? address
          : '';

  const allowRemoteForDropdown =
    activeDropdown === 'addr' ||
    ((activeDropdown === 'dep' || activeDropdown === 'dest') && category !== 'flight');

  useEffect(() => {
    if (!activeDropdown || !allowRemoteForDropdown || activeQuery.trim().length < 2) {
      setRemoteSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchRemoteAddresses(activeQuery, controller.signal, tripDestination).then(
        (hits) => {
          if (!controller.signal.aborted) {
            setRemoteSuggestions(hits);
          }
        }
      );
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeDropdown, allowRemoteForDropdown, activeQuery, tripDestination]);

  const getDropdownOptions = (field: 'dep' | 'dest' | 'addr'): PlaceSuggestion[] => {
    if (activeDropdown !== field) return [];
    const q = field === 'dep' ? departureCity : field === 'dest' ? destinationCity : address;
    if (!q.trim()) return [];

    const local: PlaceSuggestion[] =
      field === 'addr'
        ? searchLocalPlaces(q)
        : searchTransitHubs(q, category).map((h) => ({
            key: `hub-${h.kind}-${h.code || h.name}`,
            code: h.code,
            title: h.name,
            subtitle: `${h.city}, ${h.country}`,
            address: h.address,
            lat: h.lat,
            lng: h.lng,
          }));

    if (field !== 'addr' && category === 'flight') {
      return local;
    }

    const seen = new Set(local.map((l) => l.title.toLowerCase()));
    const combined = [...local];
    for (const r of remoteSuggestions) {
      if (!seen.has(r.title.toLowerCase())) {
        combined.push(r);
      }
    }
    return combined.slice(0, 7);
  };

  const handleGeocode = async () => {
    if (!address.trim()) return;
    setLocating(true);
    setGeoStatus(null);
    const coords = await geocodeAddress(address, tripDestination);
    setLocating(false);
    if (coords) {
      setLat(coords.lat);
      setLng(coords.lng);
      if (coords.address && coords.address.length > address.trim().length) {
        setAddress(coords.address);
      }
      setGeoStatus(`Pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
    } else {
      setGeoStatus('Could not locate automatically — address still routes in Maps.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isTransitMode =
      category === 'flight' ||
      category === 'train' ||
      category === 'bus' ||
      category === 'car';
    const dep = departureCity.trim();
    const dest = destinationCity.trim();
    const resolvePlace = (
      text: string,
      chosen: PlaceSuggestion | null
    ): PlaceSuggestion | null => {
      if (chosen) return chosen;
      if (category !== 'flight') return null;
      const codeMatch =
        text.match(/^\s*([A-Z]{3})\s*$/i) || text.match(/\(\s*([A-Z]{3})\s*\)/);
      const hub = codeMatch?.[1] ? findAirportByCode(codeMatch[1]) : undefined;
      if (!hub) return null;
      return {
        key: `hub-${hub.code}`,
        code: hub.code,
        title: formatHubDisplay(hub),
        subtitle: `${hub.city}, ${hub.country}`,
        address: hub.address,
        lat: hub.lat,
        lng: hub.lng,
      };
    };

    const depPlace = resolvePlace(dep, selectedDepPlace);
    const destPlace = resolvePlace(dest, selectedDestPlace);

    const depLabel = depPlace ? depPlace.title : dep;
    const destLabel = destPlace ? destPlace.title : dest;
    const shortDep = depPlace?.code || dep;
    const shortDest = destPlace?.code || dest;

    const derivedTitle =
      isTransitMode && shortDep && shortDest
        ? `${shortDep} → ${shortDest}`
        : title.trim() ||
          (isTransitMode && (shortDep || shortDest) ? shortDep || shortDest : '');

    if (!derivedTitle) return;

    const primaryAddress =
      address.trim() || (isTransitMode ? depPlace?.address || depLabel || destLabel : '');
    let finalLat = depPlace?.lat ?? lat;
    let finalLng = depPlace?.lng ?? lng;
    if (primaryAddress && (finalLat === undefined || finalLng === undefined)) {
      const quick = await geocodeAddress(primaryAddress, tripDestination);
      if (quick) {
        finalLat = quick.lat;
        finalLng = quick.lng;
      }
    }

    let arrivalLoc = initialItem?.arrivalLocation;
    if (isTransitMode && destLabel) {
      let arrLat =
        destPlace?.lat ?? (arrivalLoc?.address === destLabel ? arrivalLoc.lat : undefined);
      let arrLng =
        destPlace?.lng ?? (arrivalLoc?.address === destLabel ? arrivalLoc.lng : undefined);
      const arrAddr = destPlace?.address || destLabel;
      if (arrLat === undefined || arrLng === undefined) {
        const arrCoords = await geocodeAddress(arrAddr, tripDestination);
        if (arrCoords) {
          arrLat = arrCoords.lat;
          arrLng = arrCoords.lng;
        }
      }
      arrivalLoc = { name: destLabel, address: arrAddr, lat: arrLat, lng: arrLng };
    } else if (!isTransitMode) {
      arrivalLoc = undefined;
    }

    const item: ItineraryItem = {
      id: initialItem?.id || createId('item'),
      date,
      endDate:
        isMultiDayTransit && endDate && endDate !== date ? endDate : undefined,
      startTime: startTime || '09:00',
      endTime: endTime || undefined,
      category,
      title: derivedTitle,
      subtitle:
        category === 'car' && !isRentalCar
          ? undefined
          : subtitle.trim() || undefined,
      confirmationCode:
        category === 'car' && !isRentalCar
          ? undefined
          : confirmationCode.trim().toUpperCase() || undefined,
      gateOrPlatform:
        category === 'car' ? undefined : gateOrPlatform.trim() || undefined,
      seat: category === 'car' ? undefined : seat.trim() || undefined,
      notes: notes.trim() || undefined,
      location: primaryAddress
        ? {
            name: (isTransitMode && depLabel) || derivedTitle,
            address: primaryAddress,
            lat: finalLat,
            lng: finalLng,
          }
        : undefined,
      arrivalLocation: arrivalLoc,
      attachments: initialItem?.attachments,
    };

    onSave(item);
  };

  const isTransit =
    category === 'flight' ||
    category === 'train' ||
    category === 'bus' ||
    category === 'car';
  const itemNoun = CATEGORY_META[category].noun;
  const headingText = initialItem ? `Edit ${itemNoun}` : `Add ${itemNoun}`;
  const submitText = initialItem ? `Save ${itemNoun}` : `Add ${itemNoun}`;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={headingText}
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">{headingText}</h2>
          <button type="button" className="icon-btn icon-btn-subtle" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
          <div className="sheet-body">
            <div className="form-stack">
              <div className="field">
                <span className="field-label">Type</span>
                <div className="category-selector">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`category-pill-btn ${category === cat ? 'active' : ''}`}
                      onClick={() => setCategory(cat)}
                    >
                      <CategoryGlyph category={cat} size={14} />
                      <span>{CATEGORY_META[cat].shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>

              {isTransit ? (
                <div className="form-grid-2">
                  <div className="field autocomplete-wrap">
                    <label className="field-label" htmlFor="item-departure">
                      {category === 'flight'
                        ? 'Departure City / Airport'
                        : category === 'train'
                          ? 'Departure Station / City'
                          : category === 'car'
                            ? 'Pick-up / Starting Location'
                            : 'Departure Terminal / City'}
                    </label>
                    <input
                      id="item-departure"
                      className="field-input"
                      autoComplete="off"
                      value={departureCity}
                      onFocus={() => setActiveDropdown('dep')}
                      onBlur={() => setTimeout(() => setActiveDropdown((c) => (c === 'dep' ? null : c)), 160)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDepartureCity(val);
                        setSelectedDepPlace(null);
                        setActiveDropdown('dep');
                        if (val.trim() && destinationCity.trim()) {
                          setTitle(`${val.trim()} → ${destinationCity.trim()}`);
                        }
                      }}
                      placeholder={
                        category === 'flight'
                          ? 'London or LHR'
                          : category === 'car'
                            ? "O'Hare Airport or street address"
                            : 'London St Pancras'
                      }
                      required
                    />
                    {getDropdownOptions('dep').length > 0 && (
                      <div className="autocomplete-menu" role="listbox">
                        {getDropdownOptions('dep').map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            className="autocomplete-option"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const display = opt.code
                                ? `${opt.title} (${opt.code})`
                                : opt.title;
                              setDepartureCity(display);
                              setSelectedDepPlace({ ...opt, title: display });
                              setAddress(opt.address);
                              setLat(opt.lat);
                              setLng(opt.lng);
                              setGeoStatus(`Pinned ${opt.title}`);
                              setActiveDropdown(null);
                            }}
                          >
                            {opt.code && (
                              <span className="autocomplete-code">{opt.code}</span>
                            )}
                            <div className="autocomplete-main">
                              <div className="autocomplete-title">{opt.title}</div>
                              <div className="autocomplete-sub">{opt.subtitle}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="field autocomplete-wrap">
                    <label className="field-label" htmlFor="item-destination">
                      {category === 'flight'
                        ? 'Destination City / Airport'
                        : category === 'train'
                          ? 'Destination Station / City'
                          : category === 'car'
                            ? 'Drop-off / Destination'
                            : 'Destination Terminal / City'}
                    </label>
                    <input
                      id="item-destination"
                      className="field-input"
                      autoComplete="off"
                      value={destinationCity}
                      onFocus={() => setActiveDropdown('dest')}
                      onBlur={() => setTimeout(() => setActiveDropdown((c) => (c === 'dest' ? null : c)), 160)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDestinationCity(val);
                        setSelectedDestPlace(null);
                        setActiveDropdown('dest');
                        if (departureCity.trim() && val.trim()) {
                          setTitle(`${departureCity.trim()} → ${val.trim()}`);
                        }
                      }}
                      placeholder={
                        category === 'flight'
                          ? 'Tokyo or HND'
                          : category === 'car'
                            ? 'Street address or city'
                            : 'Paris Gare du Nord'
                      }
                      required
                    />
                    {getDropdownOptions('dest').length > 0 && (
                      <div className="autocomplete-menu" role="listbox">
                        {getDropdownOptions('dest').map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            className="autocomplete-option"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const display = opt.code
                                ? `${opt.title} (${opt.code})`
                                : opt.title;
                              setDestinationCity(display);
                              setSelectedDestPlace({ ...opt, title: display });
                              setActiveDropdown(null);
                            }}
                          >
                            {opt.code && (
                              <span className="autocomplete-code">{opt.code}</span>
                            )}
                            <div className="autocomplete-main">
                              <div className="autocomplete-title">{opt.title}</div>
                              <div className="autocomplete-sub">{opt.subtitle}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label className="field-label" htmlFor="item-title">
                    Title
                  </label>
                  <input
                    id="item-title"
                    className="field-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      category === 'stay'
                        ? 'Hotel Check-in'
                        : category === 'dining'
                          ? 'Dinner at Monk'
                          : category === 'ticket'
                            ? 'Nezu Museum'
                            : 'Morning Walk'
                    }
                    required
                  />
                </div>
              )}

              {isMultiDayTransit ? (
                <>
                  <div className="form-grid-2">
                    <div className="field">
                      <label className="field-label" htmlFor="item-date">
                        Departs Date
                      </label>
                      <input
                        id="item-date"
                        type="date"
                        className="field-input tabular"
                        value={date}
                        onChange={(e) => {
                          const nextDate = e.target.value;
                          setDate(nextDate);
                          if (!endDateManual) {
                            setEndDate(nextDate);
                          }
                        }}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="item-start">
                        Departs Time
                      </label>
                      <input
                        id="item-start"
                        type="time"
                        className="field-input tabular"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label className="field-label" htmlFor="item-end-date">
                        Arrives Date
                        {draftTiming && draftTiming.dayDelta !== 0
                          ? ` (${formatDayDelta(draftTiming.dayDelta)}d)`
                          : ''}
                      </label>
                      <input
                        id="item-end-date"
                        type="date"
                        className="field-input tabular"
                        value={endDate}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          setEndDateManual(true);
                        }}
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="item-end">
                        Arrives Time
                      </label>
                      <input
                        id="item-end"
                        type="time"
                        className="field-input tabular"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                      />
                    </div>
                  </div>

                  {draftTiming && (draftTiming.duration || draftTiming.tzNote) && (
                    <div className="flight-timing-preview tabular">
                      {[
                        draftTiming.duration,
                        draftTiming.dayDelta !== 0
                          ? `Arrives ${formatDayHeading(draftTiming.resolvedEndDate).weekdayShort}, ${
                              formatDayHeading(draftTiming.resolvedEndDate).compact
                            } (${formatDayDelta(draftTiming.dayDelta)})`
                          : null,
                        draftTiming.tzNote,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Date on its own row + Start / End cleanly 50/50 so PM never clips */}
                  <div className="field">
                    <label className="field-label" htmlFor="item-date">
                      Date
                    </label>
                    <input
                      id="item-date"
                      type="date"
                      className="field-input tabular"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label className="field-label" htmlFor="item-start">
                        Start
                      </label>
                      <input
                        id="item-start"
                        type="time"
                        className="field-input tabular"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="item-end">
                        End
                      </label>
                      <input
                        id="item-end"
                        type="time"
                        className="field-input tabular"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Address field only for non-transit stops (flights/trains/buses/cars already have From & To) */}
              {!isTransit && (
                <div className="field autocomplete-wrap">
                  <label className="field-label" htmlFor="item-address">
                    Address / Location (clickable in Maps)
                  </label>
                  <input
                    id="item-address"
                    className="field-input"
                    autoComplete="off"
                    value={address}
                    onFocus={() => setActiveDropdown('addr')}
                    onBlur={() =>
                      setTimeout(
                        () => setActiveDropdown((c) => (c === 'addr' ? null : c)),
                        160
                      )
                    }
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setLat(undefined);
                      setLng(undefined);
                      setGeoStatus(null);
                      setActiveDropdown('addr');
                    }}
                    placeholder="Street address, airport, station, or venue"
                  />
                  {getDropdownOptions('addr').length > 0 && (
                    <div className="autocomplete-menu" role="listbox">
                      {getDropdownOptions('addr').map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          className="autocomplete-option"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setAddress(opt.address);
                            setLat(opt.lat);
                            setLng(opt.lng);
                            setGeoStatus(`Pinned ${opt.title}`);
                            setActiveDropdown(null);
                          }}
                        >
                          {opt.code && (
                            <span className="autocomplete-code">{opt.code}</span>
                          )}
                          <div className="autocomplete-main">
                            <div className="autocomplete-title">{opt.title}</div>
                            <div className="autocomplete-sub">{opt.subtitle}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {address.trim() && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        marginTop: 4,
                        flexWrap: 'wrap',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 11px', fontSize: 12.5 }}
                        onClick={handleGeocode}
                        disabled={locating}
                      >
                        <MapPin size={13} />
                        {locating
                          ? 'Locating…'
                          : lat !== undefined
                            ? 'Re-pin on Map'
                            : 'Pin on Map'}
                      </button>

                      <a
                        href={getDirectionsUrl(
                          { address: address.trim(), lat, lng },
                          settings.mapsProvider
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="address-link"
                        style={{ marginTop: 0, fontSize: 12.5 }}
                        onClick={(e) =>
                          openDirections(
                            { address: address.trim(), lat, lng },
                            settings.mapsProvider,
                            e
                          )
                        }
                      >
                        <span>Open in Maps</span>
                        <ArrowUpRight size={13} />
                      </a>
                    </div>
                  )}
                  {geoStatus && (
                    <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {geoStatus}
                    </span>
                  )}
                </div>
              )}

              {/* Contextual primary carrier/flight # for Flight/Train/Bus */}
              {(category === 'flight' || category === 'train' || category === 'bus') && (
                <div className="field">
                  <label className="field-label" htmlFor="item-subtitle">
                    {category === 'flight'
                      ? 'Airline & Flight #'
                      : category === 'train'
                        ? 'Rail Line & Train #'
                        : 'Bus Carrier & Route'}
                  </label>
                  <input
                    id="item-subtitle"
                    className="field-input"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder={
                      category === 'flight'
                        ? 'Alaska Airlines · Flight 324'
                        : category === 'train'
                          ? 'Shinkansen · Nozomi 27'
                          : 'FlixBus · Route 402'
                    }
                  />
                </div>
              )}

              {/* Contextual Rental Car toggle for Car / Drive */}
              {category === 'car' && (
                <>
                  <label className="ios-switch-row">
                    <span>Rental car (add agency &amp; confirmation #)</span>
                    <span className="ios-switch">
                      <input
                        type="checkbox"
                        checked={isRentalCar}
                        onChange={(e) => setIsRentalCar(e.target.checked)}
                      />
                      <span className="ios-switch-track" aria-hidden="true" />
                    </span>
                  </label>

                  {isRentalCar && (
                    <div className="form-grid-2">
                      <div className="field">
                        <label className="field-label" htmlFor="item-subtitle">
                          Rental Agency / Vehicle
                        </label>
                        <input
                          id="item-subtitle"
                          className="field-input"
                          value={subtitle}
                          onChange={(e) => setSubtitle(e.target.value)}
                          placeholder="Enterprise · Midsize SUV"
                        />
                      </div>
                      <div className="field">
                        <label className="field-label" htmlFor="item-code">
                          Confirmation #
                        </label>
                        <input
                          id="item-code"
                          className="field-input"
                          style={{ fontFamily: 'var(--font-mono)' }}
                          value={confirmationCode}
                          onChange={(e) => setConfirmationCode(e.target.value)}
                          placeholder="ENT8492"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Progressive disclosure for optional booking metadata & notes */}
              <button
                type="button"
                className="disclosure-toggle"
                onClick={() => setShowMoreDetails((v) => !v)}
              >
                {showMoreDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                <span>
                  {showMoreDetails
                    ? 'Hide extra details'
                    : category === 'car'
                      ? 'Add notes'
                      : 'Add booking details & notes'}
                </span>
              </button>

              {showMoreDetails && (
                <div className="form-stack">
                  {!isTransit && (
                    <div className="field">
                      <label className="field-label" htmlFor="item-subtitle">
                        Details / Subtitle
                      </label>
                      <input
                        id="item-subtitle"
                        className="field-input"
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        placeholder="Timed entry · 2 Guests"
                      />
                    </div>
                  )}

                  {category !== 'car' && (
                    <div className="form-grid-2">
                      <div className="field">
                        <label className="field-label" htmlFor="item-code">
                          Confirmation / Booking #
                        </label>
                        <input
                          id="item-code"
                          className="field-input"
                          style={{ fontFamily: 'var(--font-mono)' }}
                          value={confirmationCode}
                          onChange={(e) => setConfirmationCode(e.target.value)}
                          placeholder="QKQKGV"
                        />
                      </div>
                      <div className="field">
                        <label className="field-label" htmlFor="item-gate">
                          {isTransit ? 'Terminal / Gate / Platform' : 'Room / Entry'}
                        </label>
                        <input
                          id="item-gate"
                          className="field-input"
                          value={gateOrPlatform}
                          onChange={(e) => setGateOrPlatform(e.target.value)}
                          placeholder={isTransit ? 'Terminal 2 · Gate G9' : 'Main Entrance'}
                        />
                      </div>
                    </div>
                  )}

                  {(category === 'flight' || category === 'train' || category === 'bus') && (
                    <div className="field">
                      <label className="field-label" htmlFor="item-seat">
                        Seat
                      </label>
                      <input
                        id="item-seat"
                        className="field-input"
                        value={seat}
                        onChange={(e) => setSeat(e.target.value)}
                        placeholder="12A"
                      />
                    </div>
                  )}

                  <div className="field">
                    <label className="field-label" htmlFor="item-notes">
                      Notes
                    </label>
                    <textarea
                      id="item-notes"
                      className="field-textarea"
                      style={{ minHeight: 76 }}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        category === 'car'
                          ? 'e.g. Parents picking up at Terminal 2 arrivals'
                          : 'Optional reminders, baggage notes, or dress code'
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="sheet-footer">
            {initialItem && onDelete ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onDelete(initialItem.id)}
              >
                <Trash2 size={15} />
                Delete
              </button>
            ) : (
              <span />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {submitText}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
