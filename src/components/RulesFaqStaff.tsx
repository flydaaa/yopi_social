import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Check, ChevronDown, HelpCircle, Link2, Users } from 'lucide-react';
import { siteConfig, type AccentTone, type ServerRule } from '../config/siteConfig';
import { useCopyToast } from '../hooks/useCopyToast';
import { useLiveCommunity } from '../live/LiveCommunityProvider';
import { mergeStaffTeam } from '../live/community';

const RULE_GROUP_ORDER: Array<ServerRule['group']> = ['chat & general', 'voicechat'];

function getRolePillClass(tone: AccentTone): string {
  switch (tone) {
    case 'yellow':
      return 'pill-yellow';
    case 'brown':
      return 'pill-brown';
    case 'fish':
      return 'pill-fish';
  }
}

function getAvatarToneClass(tone: AccentTone): string {
  switch (tone) {
    case 'yellow':
      return 'staff-avatar-yellow';
    case 'brown':
      return 'staff-avatar-brown';
    case 'fish':
      return 'staff-avatar-fish';
  }
}

function getPunishmentPillClass(punishment: string): string {
  const normalized = punishment.trim().toLowerCase();
  if (normalized === 'ban') {
    return 'pill-brown';
  }
  if (normalized === 'mute / ban' || normalized === 'mute') {
    return 'pill-yellow';
  }
  return 'pill-neutral';
}

interface RulesFaqStaffProps {
  /** which blocks to render. "all" keeps the old single-page behaviour. */
  show?: 'all' | 'rules' | 'team';
}

export function RulesFaqStaff({ show = 'all' }: RulesFaqStaffProps) {
  const baseId = useId();
  const [openFaqId, setOpenFaqId] = useState<string | null>(siteConfig.faq[0]?.id ?? null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const { copiedKey, toastMsg, copy } = useCopyToast();

  const showRules = show === 'all' || show === 'rules';
  const showTeam = show === 'all' || show === 'team';
  const live = useLiveCommunity();
  const staffTeam = useMemo(
    () => mergeStaffTeam(siteConfig.staffTeam, live.data?.team ?? null),
    [live.data?.team],
  );
  const liveTeamActive =
    live.data?.teamStatus === 'ok' && (live.data.team?.length ?? 0) > 0;

  const groupedRules = useMemo(() => {
    return RULE_GROUP_ORDER.map((group) => ({
      group,
      items: siteConfig.rules.filter((rule) => rule.group === group),
    })).filter((entry) => entry.items.length > 0);
  }, []);

  const toggleFaq = (id: string) => {
    setOpenFaqId((current) => (current === id ? null : id));
  };

  const sectionLabelProps =
    show === 'rules'
      ? { 'aria-labelledby': `${baseId}-rules-title` }
      : show === 'team'
        ? { 'aria-labelledby': `${baseId}-team-title` }
        : { 'aria-label': 'server rules and team' };

  return (
    <section id={`${baseId}-info`} className="section" {...sectionLabelProps}>
      <div className="container">
        <div className="info-stack">
          {showRules && (
            <>
              {/* server rules */}
              <div id="rules" className="info-block" aria-labelledby={`${baseId}-rules-title`}>
                <div className="info-block-head">
                  <div>
                    <h2 id={`${baseId}-rules-title`} className="info-block-title">
                      <BookOpen
                        size={20}
                        style={{ color: 'var(--accent-yellow-hover)' }}
                        aria-hidden="true"
                      />
                      <span>server rules</span>
                    </h2>
                    <p className="rules-intro">
                      by staying in the server, you agree to follow these rules along with discord&apos;s{' '}
                      <a
                        href="https://discord.com/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rules-inline-link"
                      >
                        terms of service
                      </a>{' '}
                      and{' '}
                      <a
                        href="https://discord.com/guidelines"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rules-inline-link"
                      >
                        community guidelines
                      </a>
                      .
                    </p>
                  </div>
                </div>

                {groupedRules.length === 0 ? (
                  <div className="info-empty-card">
                    <span>rules will be posted here soon.</span>
                  </div>
                ) : (
                  <>
                    <div className="rules-groups">
                      {groupedRules.map(({ group, items }) => (
                        <div key={group} className="rules-group-card">
                          <div className="rules-group-head">
                            <h3 className="rules-group-title">{group}</h3>
                            <span className="pill pill-neutral" style={{ fontSize: '0.74rem' }}>
                              {items.length}
                            </span>
                          </div>

                          <ol className="rules-list">
                            {items.map((rule) => {
                              const punishment = rule.punishment?.trim();
                              const isCopied = copiedKey === rule.id;
                              const ruleUrl = `https://yopi.social/rules/#${rule.id}`;
                              return (
                                <li key={rule.id} id={rule.id} className="rules-row">
                                  <div className="rules-row-main">
                                    <span className="rules-row-num" aria-hidden="true">
                                      {rule.number}.
                                    </span>
                                    <span className="rules-row-text">{rule.text}</span>
                                  </div>
                                  <div className="rules-row-actions">
                                    {punishment && (
                                      <span
                                        className={`pill rules-punishment ${getPunishmentPillClass(punishment)}`}
                                      >
                                        {punishment}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className={`rule-anchor-btn${isCopied ? ' is-copied' : ''}`}
                                      aria-label={`copy link to rule ${rule.number}`}
                                      title={isCopied ? 'copied link' : 'copy link to rule'}
                                      onClick={() =>
                                        void copy(
                                          rule.id,
                                          ruleUrl,
                                          `copied link to rule ${rule.number}`,
                                          `copy failed — ${ruleUrl}`
                                        )
                                      }
                                    >
                                      {isCopied ? (
                                        <Check size={14} aria-hidden="true" />
                                      ) : (
                                        <Link2 size={14} aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      ))}
                    </div>

                    {siteConfig.rulesFooter.trim() && (
                      <p className="rules-footer-note">{siteConfig.rulesFooter}</p>
                    )}
                  </>
                )}
              </div>

              {/* faq (only rendered when populated) */}
              {siteConfig.faq.length > 0 && (
                <div id="faq" className="info-block" aria-labelledby={`${baseId}-faq-title`}>
                  <div className="info-block-head">
                    <h2 id={`${baseId}-faq-title`} className="info-block-title">
                      <HelpCircle
                        size={20}
                        style={{ color: 'var(--accent-fish)' }}
                        aria-hidden="true"
                      />
                      <span>faq</span>
                    </h2>
                    <span className="pill pill-fish">
                      {siteConfig.faq.length} {siteConfig.faq.length === 1 ? 'question' : 'questions'}
                    </span>
                  </div>

                  <div className="faq-list">
                    {siteConfig.faq.map((item) => {
                      const isOpen = openFaqId === item.id;
                      const triggerId = `${baseId}-faq-trigger-${item.id}`;
                      const panelId = `${baseId}-faq-panel-${item.id}`;

                      return (
                        <div
                          key={item.id}
                          className={`faq-item ${isOpen ? 'faq-item-open' : ''}`}
                        >
                          <h3 style={{ margin: 0 }}>
                            <button
                              id={triggerId}
                              type="button"
                              className="faq-trigger"
                              aria-expanded={isOpen}
                              aria-controls={panelId}
                              onClick={() => toggleFaq(item.id)}
                            >
                              <span className="faq-trigger-left">
                                {item.category && (
                                  <span className="pill pill-neutral" style={{ fontSize: '0.72rem' }}>
                                    {item.category}
                                  </span>
                                )}
                                <span className="faq-question">{item.question}</span>
                              </span>
                              <ChevronDown size={18} className="faq-chevron" aria-hidden="true" />
                            </button>
                          </h3>

                          <div
                            ref={(el) => {
                              if (el) {
                                (el as HTMLElement & { inert?: boolean }).inert = !isOpen;
                              }
                            }}
                            id={panelId}
                            role="region"
                            aria-labelledby={triggerId}
                            className="faq-panel"
                            aria-hidden={!isOpen}
                          >
                            <div className="faq-panel-inner">
                              <p className="faq-answer">{item.answer}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {showTeam && (
            <div id="team" className="info-block" aria-labelledby={`${baseId}-team-title`}>
              <div className="info-block-head">
                <h2 id={`${baseId}-team-title`} className="info-block-title">
                  <Users size={20} style={{ color: 'var(--accent-brown)' }} aria-hidden="true" />
                  <span>team</span>
                  {liveTeamActive && (
                    <span
                      className="pill pill-neutral staff-live-pill"
                      title="names, usernames and avatars update from discord"
                    >
                      <span className="status-dot status-dot-live" aria-hidden="true" />
                      live
                    </span>
                  )}
                </h2>
                <Link to="/apply" className="btn btn-secondary btn-sm">
                  apply for mod
                </Link>
              </div>

              {staffTeam.length === 0 ? (
                <div className="info-empty-card">
                  <span>team list coming soon.</span>
                </div>
              ) : (
                <ul className="staff-grid">
                  {staffTeam.map((member) => {
                    const avatarSrc = member.avatarUrl?.trim() ?? '';
                    const showAvatarImg = avatarSrc.length > 0 && !failedAvatars[avatarSrc];
                    const roleText = member.role.trim();
                    const bioText = member.bio.trim();

                    return (
                      <li key={member.id} className="card card-interactive staff-card">
                        <div className="staff-card-top">
                          <div
                            className={`staff-avatar ${getAvatarToneClass(member.roleTone)}`}
                            aria-hidden={showAvatarImg ? undefined : true}
                          >
                            {showAvatarImg ? (
                              <img
                                src={avatarSrc}
                                alt={`${member.name} avatar`}
                                width={96}
                                height={96}
                                loading="lazy"
                                onError={() =>
                                  setFailedAvatars((prev) =>
                                    prev[avatarSrc] ? prev : { ...prev, [avatarSrc]: true },
                                  )
                                }
                              />
                            ) : (
                              <span>{member.initials}</span>
                            )}
                          </div>

                          <div className="staff-identity">
                            <div className="staff-name-row">
                              <h3 className="staff-name">{member.name}</h3>
                              {roleText && (
                                <span className={`pill ${getRolePillClass(member.roleTone)}`}>
                                  {roleText}
                                </span>
                              )}
                            </div>
                            <div className="staff-handle">{member.handle}</div>
                          </div>
                        </div>

                        {bioText && <p className="staff-bio">{bioText}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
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
