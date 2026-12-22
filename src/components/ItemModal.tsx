import React, { useState } from 'react';
import { ArrowUpRight, MapPin, Trash2, X } from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItemCategory,
  type ItineraryItem,
} from '../types';
import { createId } from '../lib/dates';
import { geocodeAddress, getDirectionsUrl } from '../lib/maps';
import {
  findAirportByCode,
  formatHubDisplay,
  searchTransitHubs,
  type TransitHub,
} from '../data/transitHubs';
import { CategoryGlyph } from './GeometricMark';

interface ItemModalProps {
  initialItem?: ItineraryItem;
  defaultDate: string;
  defaultStartTime?: string;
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
  const [selectedDepHub, setSelectedDepHub] = useState<TransitHub | null>(null);
  const [selectedDestHub, setSelectedDestHub] = useState<TransitHub | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<'dep' | 'dest' | null>(null);
  const [title, setTitle] = useState(initialItem?.title || '');
  const [subtitle, setSubtitle] = useState(initialItem?.subtitle || '');
  const [date, setDate] = useState(initialItem?.date || defaultDate);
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
  const [locating, setLocating] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const handleGeocode = async () => {
    if (!address.trim()) return;
    setLocating(true);
    setGeoStatus(null);
    const coords = await geocodeAddress(address);
    setLocating(false);
    if (coords) {
      setLat(coords.lat);
      setLng(coords.lng);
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
    const resolveTransitHub = (text: string, chosen: TransitHub | null): TransitHub | null => {
      if (chosen) return chosen;
      if (category !== 'flight') return null;
      const codeMatch =
        text.match(/^\s*([A-Z]{3})\s*$/i) || text.match(/\(\s*([A-Z]{3})\s*\)/);
      return codeMatch?.[1] ? findAirportByCode(codeMatch[1]) || null : null;
    };

    const depHub = resolveTransitHub(dep, selectedDepHub);
    const destHub = resolveTransitHub(dest, selectedDestHub);

    const depLabel = depHub ? formatHubDisplay(depHub) : dep;
    const destLabel = destHub ? formatHubDisplay(destHub) : dest;
    const shortDep = depHub?.code || dep;
    const shortDest = destHub?.code || dest;

    const derivedTitle =
      isTransitMode && shortDep && shortDest
        ? `${shortDep} → ${shortDest}`
        : title.trim() ||
          (isTransitMode && (shortDep || shortDest) ? shortDep || shortDest : '');

    if (!derivedTitle) return;

    const primaryAddress =
      address.trim() || (isTransitMode ? depHub?.address || depLabel || destLabel : '');
    let finalLat = depHub?.lat ?? lat;
    let finalLng = depHub?.lng ?? lng;
    if (primaryAddress && (finalLat === undefined || finalLng === undefined)) {
      const quick = await geocodeAddress(primaryAddress);
      if (quick) {
        finalLat = quick.lat;
        finalLng = quick.lng;
      }
    }

    let arrivalLoc = initialItem?.arrivalLocation;
    if (isTransitMode && destLabel) {
      let arrLat = destHub?.lat ?? (arrivalLoc?.address === destLabel ? arrivalLoc.lat : undefined);
      let arrLng = destHub?.lng ?? (arrivalLoc?.address === destLabel ? arrivalLoc.lng : undefined);
      const arrAddr = destHub?.address || destLabel;
      if (arrLat === undefined || arrLng === undefined) {
        const arrCoords = await geocodeAddress(arrAddr);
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
      startTime: startTime || '09:00',
      endTime: endTime || undefined,
      category,
      title: derivedTitle,
      subtitle: subtitle.trim() || undefined,
      confirmationCode: confirmationCode.trim().toUpperCase() || undefined,
      gateOrPlatform: gateOrPlatform.trim() || undefined,
      seat: seat.trim() || undefined,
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
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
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
                      <CategoryGlyph category={cat} size={10} />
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
                        setSelectedDepHub(null);
                        setActiveDropdown('dep');
                        if (val.trim() && destinationCity.trim()) {
                          setTitle(`${val.trim()} → ${destinationCity.trim()}`);
                        }
                      }}
                      placeholder={
                        category === 'flight' ? 'London or LHR' : 'London St Pancras'
                      }
                      required
                    />
                    {activeDropdown === 'dep' &&
                      searchTransitHubs(departureCity, category).length > 0 && (
                        <div className="autocomplete-menu" role="listbox">
                          {searchTransitHubs(departureCity, category).map((hub) => (
                            <button
                              key={`${hub.kind}-${hub.code || hub.name}`}
                              type="button"
                              className="autocomplete-option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                const display = formatHubDisplay(hub);
                                setDepartureCity(display);
                                setSelectedDepHub(hub);
                                setAddress(hub.address);
                                setLat(hub.lat);
                                setLng(hub.lng);
                                setGeoStatus(`Pinned ${hub.name}`);
                                setActiveDropdown(null);
                              }}
                            >
                              {hub.code && (
                                <span className="autocomplete-code">{hub.code}</span>
                              )}
                              <div className="autocomplete-main">
                                <div className="autocomplete-title">{hub.name}</div>
                                <div className="autocomplete-sub">
                                  {hub.city}, {hub.country}
                                </div>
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
                        setSelectedDestHub(null);
                        setActiveDropdown('dest');
                        if (departureCity.trim() && val.trim()) {
                          setTitle(`${departureCity.trim()} → ${val.trim()}`);
                        }
                      }}
                      placeholder={
                        category === 'flight' ? 'Tokyo or HND' : 'Paris Gare du Nord'
                      }
                      required
                    />
                    {activeDropdown === 'dest' &&
                      searchTransitHubs(destinationCity, category).length > 0 && (
                        <div className="autocomplete-menu" role="listbox">
                          {searchTransitHubs(destinationCity, category).map((hub) => (
                            <button
                              key={`${hub.kind}-${hub.code || hub.name}`}
                              type="button"
                              className="autocomplete-option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                const display = formatHubDisplay(hub);
                                setDestinationCity(display);
                                setSelectedDestHub(hub);
                                setActiveDropdown(null);
                              }}
                            >
                              {hub.code && (
                                <span className="autocomplete-code">{hub.code}</span>
                              )}
                              <div className="autocomplete-main">
                                <div className="autocomplete-title">{hub.name}</div>
                                <div className="autocomplete-sub">
                                  {hub.city}, {hub.country}
                                </div>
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

              <div className="field">
                <label className="field-label" htmlFor="item-subtitle">
                  {category === 'car'
                    ? 'Rental Agency / Vehicle'
                    : isTransit
                      ? 'Carrier & Flight / Train Number'
                      : 'Details / Subtitle'}
                </label>
                <input
                  id="item-subtitle"
                  className="field-input"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder={
                    category === 'car'
                      ? 'Enterprise · Midsize SUV'
                      : isTransit
                        ? 'Japan Airlines · JL 001'
                        : 'Timed entry · 2 Guests'
                  }
                />
              </div>

              <div className="form-grid-2">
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
              </div>

              <div className="field">
                <label className="field-label" htmlFor="item-address">
                  Address / Location (clickable in Maps)
                </label>
                <input
                  id="item-address"
                  className="field-input"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setLat(undefined);
                    setLng(undefined);
                    setGeoStatus(null);
                  }}
                  placeholder="Street address, station, or airport"
                />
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
                    placeholder="JL84K2"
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
                    placeholder={isTransit ? 'Platform 16 · Car 7' : 'Main Entrance'}
                  />
                </div>
              </div>

              {isTransit && (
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
                  placeholder="Optional reminders, baggage notes, or dress code"
                />
              </div>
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
