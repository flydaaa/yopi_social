import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Gift,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { siteConfig, type GiveawayItem } from '../config/siteConfig';
import { useCountdown } from '../hooks/useCountdown';
import '../styles/community.css';

function getCategoryPillClass(category: string): string {
  const normalized = category.toLowerCase();
  if (normalized.includes('nitro')) return 'pill-yellow';
  if (normalized.includes('minecraft') || normalized.includes('smp')) return 'pill-fish';
  if (normalized.includes('gift') || normalized.includes('card')) return 'pill-brown';
  return 'pill-neutral';
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

interface GiveawayCardProps {
  giveaway: GiveawayItem;
  inviteUrl: string;
}

function GiveawayCard({ giveaway, inviteUrl }: GiveawayCardProps) {
  const countdown = useCountdown(giveaway.endsAt);
  const categoryClass = getCategoryPillClass(giveaway.category);

  return (
    <article
      className={`card card-interactive giveaway-card${
        giveaway.featured ? ' giveaway-card-featured' : ''
      }`}
    >
      <div className="giveaway-card-top">
        <div className="giveaway-card-pills">
          <span className={`pill ${categoryClass}`}>{giveaway.category.toLowerCase()}</span>
          <span className="pill pill-neutral mono">{giveaway.prizeValue.toLowerCase()}</span>
        </div>
        {giveaway.featured && (
          <span className="pill pill-yellow">
            <Sparkles size={12} aria-hidden="true" />
            featured
          </span>
        )}
      </div>

      <div>
        <h3 className="giveaway-card-title">{giveaway.title.toLowerCase()}</h3>
        {giveaway.description && (
          <p className="giveaway-card-desc" style={{ marginTop: 6 }}>
            {giveaway.description.toLowerCase()}
          </p>
        )}
      </div>

      <div
        className="giveaway-countdown"
        aria-label={`time remaining: ${countdown.formatted.toLowerCase()}`}
      >
        <div className="giveaway-countdown-label">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={12} aria-hidden="true" />
            {countdown.isExpired ? 'entry window' : 'ends in'}
          </span>
          {!countdown.isExpired && (
            <span className="status-dot status-dot-live" aria-hidden="true" />
          )}
        </div>

        {countdown.isExpired ? (
          <div className="giveaway-expired">ended · drawing winner in discord</div>
        ) : (
          <div className="giveaway-countdown-units">
            <div className="giveaway-unit">
              <span className="giveaway-unit-num">{padTwo(countdown.days)}</span>
              <span className="giveaway-unit-key">days</span>
            </div>
            <div className="giveaway-unit">
              <span className="giveaway-unit-num">{padTwo(countdown.hours)}</span>
              <span className="giveaway-unit-key">hrs</span>
            </div>
            <div className="giveaway-unit">
              <span className="giveaway-unit-num">{padTwo(countdown.minutes)}</span>
              <span className="giveaway-unit-key">min</span>
            </div>
            <div className="giveaway-unit">
              <span className="giveaway-unit-num">{padTwo(countdown.seconds)}</span>
              <span className="giveaway-unit-key">sec</span>
            </div>
          </div>
        )}
      </div>

      <div className="giveaway-meta">
        <span className="giveaway-meta-item">
          <User size={14} aria-hidden="true" />
          <span>host</span>
          <span className="mono">{giveaway.host.toLowerCase()}</span>
        </span>
        <span className="text-muted" aria-hidden="true">
          ·
        </span>
        <span className="giveaway-meta-item">
          <Users size={14} aria-hidden="true" />
          <span>
            {giveaway.winnersCount} {giveaway.winnersCount === 1 ? 'winner' : 'winners'}
          </span>
        </span>
      </div>

      <div className="giveaway-card-footer">
        {giveaway.entryRequirement && (
          <div className="giveaway-req-row">
            <span className="pill pill-neutral">
              <ShieldCheck size={13} aria-hidden="true" />
              {giveaway.entryRequirement.toLowerCase()}
            </span>
          </div>
        )}

        <a
          href={inviteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`btn giveaway-cta ${
            giveaway.featured ? 'btn-primary' : 'btn-secondary'
          }`}
        >
          <span>enter in discord</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

export function GiveawaysSection() {
  const { giveaways, pastWinners, server } = siteConfig;
  const hasGiveaways = giveaways.length > 0;

  return (
    <section id="giveaways" className="section section-tight" aria-labelledby="giveaways-heading">
      <div className="container">
        <div className="section-header-row" style={{ marginBottom: 24 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h2 id="giveaways-heading" className="section-title">
              giveaways
            </h2>
          </div>

          {hasGiveaways && (
            <span className="pill pill-yellow">
              <span className="status-dot status-dot-live" aria-hidden="true" />
              {giveaways.length} active
            </span>
          )}
        </div>

        {hasGiveaways ? (
          <div className="giveaways-grid">
            {giveaways.map((item) => (
              <GiveawayCard key={item.id} giveaway={item} inviteUrl={server.inviteUrl} />
            ))}
          </div>
        ) : (
          <div className="comm-empty-card" role="status">
            <div className="comm-empty-main">
              <div className="comm-empty-icon">
                <Gift size={18} aria-hidden="true" />
              </div>
              <p className="comm-empty-text">no active giveaways right now.</p>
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
        )}

        {pastWinners.length > 0 && (
          <div className="winners-strip" aria-labelledby="past-winners-heading">
            <div className="winners-header">
              <h3 id="past-winners-heading" className="winners-title">
                <Trophy size={17} aria-hidden="true" />
                past winners
              </h3>
              <span className="pill pill-neutral">
                <CheckCircle2 size={13} aria-hidden="true" />
                verified in #giveaways
              </span>
            </div>

            <ul className="winners-list">
              {pastWinners.map((entry) => (
                <li key={entry.id} className="winner-row">
                  <div className="winner-main">
                    <span className="winner-handle">{entry.winner.toLowerCase()}</span>
                    <span className="winner-prize">{entry.prize.toLowerCase()}</span>
                  </div>
                  <div className="winner-aside">
                    <span className={`pill ${getCategoryPillClass(entry.category)}`}>
                      {entry.category.toLowerCase()}
                    </span>
                    <span className="winner-date">{entry.date.toLowerCase()}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
