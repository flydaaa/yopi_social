import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Gamepad2,
  Globe,
  Sparkles,
  User,
} from 'lucide-react';
import {
  siteConfig,
  type CommunityEvent,
  type EventCategory,
} from '../config/siteConfig';
import { useCountdown } from '../hooks/useCountdown';
import { useCopyToast } from '../hooks/useCopyToast';
import '../styles/community.css';

const INTERESTED_STORAGE_KEY = 'yopi-interested-events';

const CATEGORY_ORDER: EventCategory[] = [
  'Game Night',
  'Minecraft',
  'Chill & Social',
  'Tournament',
];

function getEventCategoryPillClass(category: EventCategory): string {
  switch (category) {
    case 'Game Night':
      return 'pill-yellow';
    case 'Minecraft':
      return 'pill-fish';
    case 'Chill & Social':
      return 'pill-brown';
    case 'Tournament':
      return 'pill-yellow';
    default:
      return 'pill-neutral';
  }
}

function getLocalTimezoneLabel(): string {
  try {
    const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(
      new Date()
    );
    const shortTz = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (shortTz && tzName) {
      return `${shortTz} (${tzName.replace(/_/g, ' ')})`.toLowerCase();
    }
    return (shortTz || tzName || 'local time').toLowerCase();
  } catch {
    return 'local time';
  }
}

function formatLocalDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'date tba';
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
      .format(date)
      .toLowerCase();
  } catch {
    return date.toLocaleString().toLowerCase();
  }
}

function loadInterestedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INTERESTED_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function isValidEventDate(iso: string): boolean {
  return !Number.isNaN(new Date(iso).getTime());
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function downloadEventIcs(
  event: CommunityEvent,
  serverName: string,
  inviteUrl: string
) {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return;

  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const now = new Date();
  const uid = `${event.id}-${start.getTime()}@yopi.social`;
  const summary = event.title.toLowerCase();
  const descriptionLines = [
    event.description ? event.description.toLowerCase() : '',
    `game: ${event.game.toLowerCase()}`,
    `host: ${event.host.toLowerCase()}`,
    `join: ${inviteUrl}`,
  ].filter(Boolean);

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeIcsText(serverName)}//Events//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    `LOCATION:${escapeIcsText(inviteUrl)}`,
    `URL:${escapeIcsText(inviteUrl)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([`${icsContent}\r\n`], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const slug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug || event.id}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface UpNextBannerProps {
  event: CommunityEvent;
  inviteUrl: string;
  displayInvite: string;
  copiedId: string | null;
  onCopyReminder: (event: CommunityEvent) => void;
  onAddToCalendar: (event: CommunityEvent) => void;
}

function UpNextBanner({
  event,
  inviteUrl,
  displayInvite,
  copiedId,
  onCopyReminder,
  onAddToCalendar,
}: UpNextBannerProps) {
  const countdown = useCountdown(event.startsAt);
  const localFormatted = useMemo(() => formatLocalDateTime(event.startsAt), [event.startsAt]);
  const isCopied = copiedId === event.id;
  const canAddToCalendar = isValidEventDate(event.startsAt);

  return (
    <div className="events-upnext" aria-label="featured upcoming event">
      <div className="events-upnext-info">
        <div className="events-upnext-top">
          <span className="pill pill-yellow">
            <Sparkles size={12} aria-hidden="true" />
            up next
          </span>
          <span className={`pill ${getEventCategoryPillClass(event.category)}`}>
            {event.category.toLowerCase()}
          </span>
          {event.vibeTag && <span className="pill pill-neutral">{event.vibeTag.toLowerCase()}</span>}
        </div>

        <h3 className="events-upnext-title">{event.title.toLowerCase()}</h3>
        {event.description && (
          <p className="events-upnext-desc">{event.description.toLowerCase()}</p>
        )}

        <div className="events-upnext-meta">
          <span className="events-meta-pair">
            <Gamepad2 size={15} aria-hidden="true" />
            <span>{event.game.toLowerCase()}</span>
          </span>
          <span className="events-meta-pair">
            <User size={15} aria-hidden="true" />
            <span>
              host <span className="mono">{event.host.toLowerCase()}</span>
            </span>
          </span>
          <span className="events-meta-pair">
            <Calendar size={15} aria-hidden="true" />
            <span>{event.displayTime.toLowerCase()}</span>
          </span>
        </div>
      </div>

      <div className="events-upnext-right">
        <div className="events-upnext-clock-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={12} aria-hidden="true" />
            {countdown.isExpired ? 'status' : 'starts in'}
          </span>
          <span className="status-dot status-dot-warm" aria-hidden="true" />
        </div>

        <div className="events-upnext-clock">
          {countdown.isExpired ? 'live now in discord' : countdown.formatted.toLowerCase()}
        </div>

        <div className="events-local-note">
          <Globe size={14} aria-hidden="true" />
          <span>your time: {localFormatted}</span>
        </div>

        <div className="events-upnext-actions">
          <a
            href={inviteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-sm"
          >
            <span>{displayInvite.toLowerCase()}</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onCopyReminder(event)}
          >
            {isCopied ? (
              <>
                <Check size={14} aria-hidden="true" />
                <span>copied</span>
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" />
                <span>copy reminder</span>
              </>
            )}
          </button>
          {canAddToCalendar && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onAddToCalendar(event)}
            >
              <CalendarPlus size={14} aria-hidden="true" />
              <span>add to calendar</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EventsSchedule() {
  const { events, server } = siteConfig;
  const [selectedCategory, setSelectedCategory] = useState<'All' | EventCategory>('All');
  const [interestedIds, setInterestedIds] = useState<string[]>(() => loadInterestedIds());
  const { copiedKey: copiedId, toastMsg, copy } = useCopyToast(2200);

  const hasEvents = events.length > 0;
  const localTzLabel = useMemo(() => getLocalTimezoneLabel(), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(INTERESTED_STORAGE_KEY, JSON.stringify(interestedIds));
    } catch {
      // ignore storage errors
    }
  }, [interestedIds]);

  const categories = useMemo(() => {
    const present = new Set(events.map((ev) => ev.category));
    const ordered = CATEGORY_ORDER.filter((cat) => present.has(cat));
    for (const ev of events) {
      if (!ordered.includes(ev.category)) {
        ordered.push(ev.category);
      }
    }
    return ordered;
  }, [events]);

  const upNextEvent = useMemo(() => {
    if (events.length === 0) return null;
    const now = Date.now();
    const sorted = [...events].sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
    const featuredUpcoming = sorted.find(
      (ev) => ev.featured && new Date(ev.startsAt).getTime() > now
    );
    if (featuredUpcoming) return featuredUpcoming;
    const nextUpcoming = sorted.find((ev) => new Date(ev.startsAt).getTime() > now);
    return nextUpcoming ?? sorted[0];
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (selectedCategory === 'All') return events;
    return events.filter((ev) => ev.category === selectedCategory);
  }, [events, selectedCategory]);

  const toggleInterested = (eventId: string) => {
    setInterestedIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  const handleCopyReminder = (event: CommunityEvent) => {
    const localTime = formatLocalDateTime(event.startsAt);
    const reminderText = `${event.title.toLowerCase()} (${event.category.toLowerCase()}) — ${localTime} · host ${event.host.toLowerCase()} · ${server.displayInvite.toLowerCase()} (${server.inviteUrl})`;
    void copy(
      event.id,
      reminderText,
      `copied reminder for ${event.title.toLowerCase()}`,
      'copy failed — try again'
    );
  };

  const handleAddToCalendar = (event: CommunityEvent) => {
    downloadEventIcs(event, server.name, server.inviteUrl);
  };

  return (
    <section id="events" className="section section-tight" aria-labelledby="events-heading">
      <div className="container">
        <div className="section-header" style={{ marginBottom: 24 }}>
          <h2 id="events-heading" className="section-title">
            events &amp; game nights
          </h2>
        </div>

        {!hasEvents ? (
          <div className="comm-empty-card" role="status">
            <div className="comm-empty-main">
              <div className="comm-empty-icon">
                <Calendar size={18} aria-hidden="true" />
              </div>
              <p className="comm-empty-text">no upcoming events right now.</p>
            </div>
            <a
              href={server.inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <span>{server.displayInvite.toLowerCase()}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        ) : (
          <>
            {upNextEvent && (
              <UpNextBanner
                event={upNextEvent}
                inviteUrl={server.inviteUrl}
                displayInvite={server.displayInvite}
                copiedId={copiedId}
                onCopyReminder={handleCopyReminder}
                onAddToCalendar={handleAddToCalendar}
              />
            )}

            <div className="events-toolbar">
              <div className="events-filters" role="group" aria-label="filter events by category">
                <button
                  type="button"
                  className={`filter-pill${selectedCategory === 'All' ? ' filter-pill-active' : ''}`}
                  aria-pressed={selectedCategory === 'All'}
                  onClick={() => setSelectedCategory('All')}
                >
                  <span>all</span>
                  <span className="filter-pill-count">{events.length}</span>
                </button>

                {categories.map((category) => {
                  const count = events.filter((ev) => ev.category === category).length;
                  const isActive = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      className={`filter-pill${isActive ? ' filter-pill-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => setSelectedCategory(category)}
                    >
                      <span>{category.toLowerCase()}</span>
                      <span className="filter-pill-count">{count}</span>
                    </button>
                  );
                })}
              </div>

              <span className="events-tz-badge" title="times shown in your local timezone">
                <Globe size={13} aria-hidden="true" />
                <span>{localTzLabel}</span>
              </span>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="events-empty">no events in this category right now.</div>
            ) : (
              <div className="events-grid">
                {filteredEvents.map((event) => {
                  const isInterested = interestedIds.includes(event.id);
                  const isCopied = copiedId === event.id;
                  const localTime = formatLocalDateTime(event.startsAt);

                  return (
                    <article key={event.id} className="card card-interactive event-card">
                      <div className="event-card-head">
                        <span className={`pill ${getEventCategoryPillClass(event.category)}`}>
                          {event.category.toLowerCase()}
                        </span>
                        {event.vibeTag && (
                          <span className="pill pill-neutral">{event.vibeTag.toLowerCase()}</span>
                        )}
                      </div>

                      <div>
                        <h3 className="event-card-title">{event.title.toLowerCase()}</h3>
                        {event.description && (
                          <p className="event-card-desc" style={{ marginTop: 6 }}>
                            {event.description.toLowerCase()}
                          </p>
                        )}
                      </div>

                      <div className="event-card-details">
                        <div className="event-detail-row">
                          <span className="event-detail-item">
                            <Calendar size={14} aria-hidden="true" />
                            <span>{event.displayTime.toLowerCase()}</span>
                          </span>
                          <span className="event-detail-sub">{localTime}</span>
                        </div>

                        <div className="event-detail-row">
                          <span className="event-detail-item">
                            <Gamepad2 size={14} aria-hidden="true" />
                            <span>{event.game.toLowerCase()}</span>
                          </span>
                          <span className="event-detail-sub">host {event.host.toLowerCase()}</span>
                        </div>
                      </div>

                      <div className="event-card-footer">
                        <div className="event-card-actions">
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              isInterested ? 'btn-interested-active' : 'btn-secondary'
                            }`}
                            aria-pressed={isInterested}
                            onClick={() => toggleInterested(event.id)}
                          >
                            {isInterested ? (
                              <>
                                <BellRing size={14} aria-hidden="true" />
                                <span>interested</span>
                              </>
                            ) : (
                              <>
                                <Bell size={14} aria-hidden="true" />
                                <span>interested</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleCopyReminder(event)}
                          >
                            {isCopied ? (
                              <>
                                <Check size={14} aria-hidden="true" />
                                <span>copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={14} aria-hidden="true" />
                                <span>copy reminder</span>
                              </>
                            )}
                          </button>

                          {isValidEventDate(event.startsAt) && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleAddToCalendar(event)}
                            >
                              <CalendarPlus size={14} aria-hidden="true" />
                              <span>add to calendar</span>
                            </button>
                          )}
                        </div>

                        <a
                          href={server.inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                        >
                          <span>join in discord</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={16} aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}
    </section>
  );
}
