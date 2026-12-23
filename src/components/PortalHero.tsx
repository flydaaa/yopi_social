import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Gift,
  Pickaxe,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useCountdown } from '../hooks/useCountdown';
import { copyText } from '../utils/clipboard';
import { getStatusPillStyle } from '../utils/statusPill';
import { useLiveCommunity } from '../live/LiveCommunityProvider';
import '../styles/portal.css';

interface PortalCountdownProps {
  targetIso: string;
  activePrefix: string;
  expiredLabel: string;
}

function PortalCountdown({
  targetIso,
  activePrefix,
  expiredLabel,
}: PortalCountdownProps) {
  const countdown = useCountdown(targetIso);

  return (
    <div
      className="portal-countdown"
      aria-live="off"
      aria-label={
        countdown.isExpired
          ? expiredLabel
          : `${activePrefix} ${countdown.formatted}`
      }
    >
      <span className="portal-countdown-prefix">
        {countdown.isExpired ? 'status' : activePrefix}
      </span>
      <span>{countdown.isExpired ? expiredLabel : countdown.formatted}</span>
    </div>
  );
}

function formatLiveTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'just now';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function PortalHero() {
  const { server, minecraft, events, giveaways } = siteConfig;
  const navigate = useNavigate();
  const live = useLiveCommunity();

  const [copiedIp, setCopiedIp] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const nextEvent = useMemo(() => {
    if (events.length === 0) return null;

    const now = Date.now();
    const upcoming = [...events]
      .filter((event) => {
        const ms = new Date(event.startsAt).getTime();
        return !Number.isNaN(ms) && ms > now;
      })
      .sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
      );

    if (upcoming.length > 0) return upcoming[0];
    return events.find((event) => event.featured) ?? events[0] ?? null;
  }, [events]);

  const activeGiveaway = useMemo(() => {
    if (giveaways.length === 0) return null;

    const now = Date.now();
    const active = [...giveaways].filter((item) => {
      const ms = new Date(item.endsAt).getTime();
      return !Number.isNaN(ms) && ms > now;
    });

    const featuredActive = active.find((item) => item.featured);
    if (featuredActive) return featuredActive;

    if (active.length > 0) {
      return active.sort(
        (a, b) => new Date(a.endsAt).getTime() - new Date(b.endsAt).getTime()
      )[0];
    }

    return giveaways.find((item) => item.featured) ?? giveaways[0] ?? null;
  }, [giveaways]);

  const statusMeta = getStatusPillStyle(minecraft.status);
  const mascotSrc = server.mascotImage.trim();
  const heroSrc = server.heroImage.trim() || mascotSrc;
  const liveCounts = live.data && live.data.total > 0 ? live.data : null;
  const liveLoading = live.status === 'loading';
  const liveStale = (liveCounts?.countsStale ?? false) || live.status === 'error';
  const liveUpdatedLabel = liveCounts ? formatLiveTime(liveCounts.countsUpdatedAt) : '';
  const liveMemberLabel = liveCounts ? `${liveCounts.online} / ${liveCounts.total} online` : '';
  const liveOfflineLabel = liveCounts ? `${liveCounts.offline} offline` : '';
  const memberCountLabel = liveMemberLabel || server.memberCountLabel.trim();
  const hasMemberCount = memberCountLabel.length > 0;
  const hasDescription = server.description.trim().length > 0;
  const hasMascotBar =
    server.statusPill.trim().length > 0 || server.founded.trim().length > 0;
  const hasJavaIp = minecraft.javaIp.trim().length > 0;
  const hasVersion = minecraft.version.trim().length > 0;
  const hasEditions = minecraft.editions.length > 0;

  /** a press anywhere on the card opens the page, except on a button or link */
  const openCard = (event: React.MouseEvent<HTMLElement>, path: string) => {
    if ((event.target as HTMLElement).closest('a, button')) return;
    navigate(path);
  };

  const handleCopyIp = async () => {
    if (!hasJavaIp) return;
    const ok = await copyText(minecraft.javaIp);
    if (ok) {
      setCopiedIp(true);
      setToastMsg(`copied ${minecraft.javaIp}`);
    } else {
      setToastMsg(`copy failed — select ${minecraft.javaIp} by hand`);
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedIp(false);
      setToastMsg(null);
    }, 2400);
  };

  return (
    <section id="home" className="section portal-hero">
      <div className="container">
        {/* Top Header Row */}
        <div className="portal-hero-top animate-fade-up">
          <div className="portal-intro">
            {hasMemberCount && (
              <div className="portal-live-row">
                <span
                  className="pill pill-yellow"
                  title={
                    liveCounts
                      ? `${liveCounts.online} online, ${liveCounts.offline} offline, ${liveCounts.total} total · ${liveStale ? 'last checked' : 'updated'} ${liveUpdatedLabel}`
                      : memberCountLabel
                  }
                >
                  <span
                    className={`status-dot ${liveStale ? 'status-dot-warm' : 'status-dot-live'}`}
                    aria-hidden="true"
                  />
                  {memberCountLabel.toLowerCase()}
                </span>
                {liveCounts && (
                  <span className="pill pill-neutral">{liveOfflineLabel.toLowerCase()}</span>
                )}
              </div>
            )}

            {!hasMemberCount && liveLoading && (
              <div className="portal-live-row" aria-hidden="true">
                <span className="portal-live-skeleton" />
              </div>
            )}

            <div className="portal-title-group">
              <h2 className="portal-brand-heading">
                {server.name.toLowerCase()}
                <span className="portal-brand-dot" aria-hidden="true" />
              </h2>
              {server.tagline.trim() && (
                <p className="portal-tagline">{server.tagline.toLowerCase()}</p>
              )}
            </div>

            {hasDescription && (
              <p className="portal-description">
                {server.description.toLowerCase()}
              </p>
            )}

            <div className="portal-cta-row">
              <a
                href={server.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-lg"
              >
                join {server.displayInvite.toLowerCase()}
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>

              <Link to="/apply" className="btn btn-secondary btn-lg">
                apply for mod
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Mascot Card */}
          {mascotSrc && (
            <div className="portal-mascot-card">
              <div className="portal-mascot-frame">
                <img
                  src={heroSrc}
                  alt="yopi mascot"
                  className="portal-mascot-img"
                  width={440}
                  height={248}
                />
              </div>

              {hasMascotBar && (
                <div className="portal-mascot-bar">
                  {server.statusPill.trim() && (
                    <span className="portal-mascot-status">
                      <span
                        className="status-dot status-dot-warm"
                        aria-hidden="true"
                      />
                      {server.statusPill.toLowerCase()}
                    </span>
                  )}
                  {server.founded.trim() && (
                    <span className="portal-mascot-meta">
                      {server.founded.toLowerCase()}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact 3-Card Utility Row */}
        <div className="portal-bento-grid" aria-label="yopi overview">
          {/* Card 1 — minecraft */}
          <article
            className="card card-interactive portal-bento-card portal-bento-card-link"
            onClick={(event) => openCard(event, '/minecraft')}
          >
            <div className="portal-bento-head">
              <span className="portal-bento-label">
                <Pickaxe size={14} aria-hidden="true" />
                minecraft
              </span>
              {minecraft.statusLabel.trim() && (
                <span className={`pill ${statusMeta.pill}`}>
                  <span
                    className={`status-dot ${statusMeta.dot}`}
                    aria-hidden="true"
                  />
                  {minecraft.statusLabel.toLowerCase()}
                </span>
              )}
            </div>

            <div className="portal-bento-body">
              {hasJavaIp ? (
                <>
                  <div className="portal-ip-row">
                    <span className="portal-ip-text" title={minecraft.javaIp}>
                      {minecraft.javaIp}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyIp}
                      className={`btn btn-sm ${copiedIp ? 'btn-primary' : 'btn-secondary'}`}
                      aria-label={`copy minecraft server ip ${minecraft.javaIp}`}
                    >
                      {copiedIp ? (
                        <>
                          <Check size={14} aria-hidden="true" />
                          copied
                        </>
                      ) : (
                        <>
                          <Copy size={14} aria-hidden="true" />
                          copy ip
                        </>
                      )}
                    </button>
                  </div>
                  {hasVersion && (
                    <p className="portal-bento-sub">
                      version {minecraft.version.toLowerCase()}
                    </p>
                  )}
                </>
              ) : (
                <p className="portal-bento-sub">server is being set up.</p>
              )}
            </div>

            <div className="portal-bento-foot">
              <div className="portal-pill-group">
                {hasEditions &&
                  minecraft.editions.map((edition) => (
                    <span key={edition} className="pill pill-neutral">
                      {edition.toLowerCase()}
                    </span>
                  ))}
              </div>
              <Link to="/minecraft" className="portal-jump-link">
                details
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* Card 2 — events */}
          <article
            className="card card-interactive portal-bento-card portal-bento-card-link"
            onClick={(event) => openCard(event, '/events')}
          >
            <div className="portal-bento-head">
              <span className="portal-bento-label">
                <Calendar size={14} aria-hidden="true" />
                events
              </span>
              {nextEvent && nextEvent.game.trim() && (
                <span className="pill pill-fish">
                  {nextEvent.game.toLowerCase()}
                </span>
              )}
            </div>

            {nextEvent ? (
              <div className="portal-bento-body">
                <h2 className="portal-bento-title">
                  {nextEvent.title.toLowerCase()}
                </h2>
                <PortalCountdown
                  targetIso={nextEvent.startsAt}
                  activePrefix="starts in"
                  expiredLabel="live now"
                />
              </div>
            ) : (
              <div className="portal-bento-body">
                <p className="portal-bento-sub">no upcoming events</p>
              </div>
            )}

            <div className="portal-bento-foot">
              <span className="portal-bento-sub">
                {nextEvent ? nextEvent.displayTime.toLowerCase() : ''}
              </span>
              <Link to="/events" className="portal-jump-link">
                events
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* Card 3 — giveaways */}
          <article
            className="card card-interactive portal-bento-card portal-bento-card-link"
            onClick={(event) => openCard(event, '/giveaways')}
          >
            <div className="portal-bento-head">
              <span className="portal-bento-label">
                <Gift size={14} aria-hidden="true" />
                giveaways
              </span>
              {activeGiveaway && activeGiveaway.entryRequirement.trim() && (
                <span className="pill pill-brown">
                  {activeGiveaway.entryRequirement.toLowerCase()}
                </span>
              )}
            </div>

            {activeGiveaway ? (
              <div className="portal-bento-body">
                <h2 className="portal-bento-title">
                  {activeGiveaway.title.toLowerCase()}
                </h2>
                <PortalCountdown
                  targetIso={activeGiveaway.endsAt}
                  activePrefix="ends in"
                  expiredLabel="drawing"
                />
              </div>
            ) : (
              <div className="portal-bento-body">
                <p className="portal-bento-sub">no active giveaways</p>
              </div>
            )}

            <div className="portal-bento-foot">
              <span className="portal-bento-sub">
                {activeGiveaway
                  ? `${activeGiveaway.prizeValue.toLowerCase()} · ${activeGiveaway.winnersCount} ${activeGiveaway.winnersCount === 1 ? 'winner' : 'winners'}`
                  : ''}
              </span>
              <Link to="/giveaways" className="portal-jump-link">
                giveaways
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </article>
        </div>

        {/* nun — custom discord status promo */}
        <article
          className="card nun-home-banner"
          onClick={(event) => openCard(event, '/nun')}
        >
          <div className="nun-home-banner-main">
            <img
              src="/nun-icon.png"
              alt=""
              className="nun-home-banner-icon"
              width={52}
              height={52}
              loading="lazy"
              decoding="async"
              aria-hidden="true"
            />
            <div className="nun-home-banner-copy">
              <span className="nun-home-banner-eyebrow">nun · community project · free</span>
              <h2 className="nun-home-banner-title">make your own custom discord status</h2>
              <p className="nun-home-banner-desc">
                build your own custom activity card for your discord profile: a title, two lines,
                pictures, a timer and buttons. no download needed.
              </p>
            </div>
          </div>
          <div className="nun-home-banner-actions">
            <a
              href={siteConfig.nun.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              open nun
              <ExternalLink size={15} aria-hidden="true" />
            </a>
            <Link to="/nun" className="portal-jump-link">
              see how it works
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </article>

        {server.promoImages.length > 0 && (
          <div className="portal-promo-grid">
            {server.promoImages.map((promo) => (
              <a
                key={promo.id}
                href={server.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="portal-promo-card"
              >
                <img src={promo.src} alt={promo.alt} loading="lazy" decoding="async" />
              </a>
            ))}
          </div>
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
