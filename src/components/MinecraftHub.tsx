import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Expand,
  ExternalLink,
  Monitor,
  Pickaxe,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useCopyToast } from '../hooks/useCopyToast';
import { getStatusPillStyle } from '../utils/statusPill';
import { GalleryArtwork, renderFeatureIcon } from './minecraft/artwork';
import '../styles/portal.css';

type CopyTarget = 'java' | 'bedrock-ip' | 'bedrock-port';
type JoinTab = 'java' | 'bedrock';

export function MinecraftHub() {
  const { minecraft, server } = siteConfig;

  const hasJavaIp = minecraft.javaIp.trim().length > 0;
  const hasBedrockIp = minecraft.bedrockIp.trim().length > 0;
  const hasBedrockPort = minecraft.bedrockPort.trim().length > 0;
  const hasIp = hasJavaIp || hasBedrockIp;
  const hasVersion = minecraft.version.trim().length > 0;
  const hasEditions = minecraft.editions.length > 0;
  const hasFeatures = minecraft.features.length > 0;
  const hasGallery = minecraft.gallery.length > 0;
  const hasJavaSteps = minecraft.howToJoin.java.length > 0;
  const hasBedrockSteps = minecraft.howToJoin.bedrock.length > 0;
  const hasHowToJoin = hasJavaSteps || hasBedrockSteps;
  const hasRules = minecraft.rules.length > 0;
  const hasAnyDetails =
    hasIp || hasFeatures || hasGallery || hasHowToJoin || hasRules;

  const { copiedKey: copiedTarget, toastMsg, copy } = useCopyToast();
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [joinTab, setJoinTab] = useState<JoinTab>(
    hasJavaSteps ? 'java' : 'bedrock'
  );
  const [openRuleIds, setOpenRuleIds] = useState<string[]>(() =>
    minecraft.rules.length > 0 ? [minecraft.rules[0].id] : []
  );

  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lightboxDialogRef = useRef<HTMLDivElement | null>(null);
  const wasLightboxOpenRef = useRef(false);

  const bedrockLaunchUrl =
    hasBedrockIp && hasBedrockPort
      ? `minecraft://?addExternalServer=${encodeURIComponent(
          minecraft.serverName.trim() || 'yopi'
        )}|${minecraft.bedrockIp}:${minecraft.bedrockPort}`
      : null;

  const galleryTags = [
    'all',
    ...Array.from(
      new Set(minecraft.gallery.map((item) => item.tag.toLowerCase()))
    ),
  ];

  const visibleGallery =
    selectedTag === 'all'
      ? minecraft.gallery
      : minecraft.gallery.filter(
          (item) => item.tag.toLowerCase() === selectedTag
        );

  const activeLightboxItem =
    lightboxIndex !== null ? minecraft.gallery[lightboxIndex] ?? null : null;
  const isLightboxOpen = activeLightboxItem !== null && lightboxIndex !== null;

  useEffect(() => {
    if (!isLightboxOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isLightboxOpen]);

  useEffect(() => {
    if (isLightboxOpen && !wasLightboxOpenRef.current) {
      wasLightboxOpenRef.current = true;
      const rafId = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    if (!isLightboxOpen && wasLightboxOpenRef.current) {
      wasLightboxOpenRef.current = false;
      lastFocusedRef.current?.focus();
      lastFocusedRef.current = null;
    }
  }, [isLightboxOpen]);

  useEffect(() => {
    if (lightboxIndex === null || minecraft.gallery.length === 0) return;

    const FOCUSABLE_SELECTOR =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxIndex(null);
      } else if (event.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % minecraft.gallery.length
        );
      } else if (event.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + minecraft.gallery.length) % minecraft.gallery.length
        );
      } else if (event.key === 'Tab') {
        const dialog = lightboxDialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.getClientRects().length > 0);
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
          if (!active || !dialog.contains(active) || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || !dialog.contains(active) || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, minecraft.gallery.length]);

  const handleCopy = (target: CopyTarget, value: string, label: string) => {
    void copy(target, value, `copied ${label}: ${value}`, `${label}: ${value}`);
  };

  const toggleRule = (id: string) => {
    setOpenRuleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allRulesOpen =
    minecraft.rules.length > 0 &&
    openRuleIds.length === minecraft.rules.length;

  const toggleAllRules = () => {
    setOpenRuleIds(allRulesOpen ? [] : minecraft.rules.map((r) => r.id));
  };

  const statusStyle = getStatusPillStyle(minecraft.status);
  const joinSteps =
    joinTab === 'java'
      ? minecraft.howToJoin.java
      : minecraft.howToJoin.bedrock;

  if (!hasAnyDetails) {
    return (
      <section id="minecraft" className="section section-tight mc-hub">
        <div className="container">
          <div className="card mc-compact-card">
            <div className="mc-compact-main">
              <div className="mc-compact-top">
                <h2 className="mc-compact-title">
                  <Pickaxe size={18} aria-hidden="true" />
                  minecraft
                </h2>
                {minecraft.statusLabel.trim() && (
                  <span className={`pill ${statusStyle.pill}`}>
                    <span
                      className={`status-dot ${statusStyle.dot}`}
                      aria-hidden="true"
                    />
                    {minecraft.statusLabel.toLowerCase()}
                  </span>
                )}
                {hasVersion && (
                  <span className="pill pill-neutral mono">
                    v{minecraft.version.toLowerCase()}
                  </span>
                )}
                {hasEditions &&
                  minecraft.editions.map((edition) => (
                    <span key={edition} className="pill pill-fish">
                      {edition.toLowerCase()}
                    </span>
                  ))}
              </div>

              <p className="mc-compact-note">
                {minecraft.statusNote.trim()
                  ? minecraft.statusNote.toLowerCase()
                  : 'server is being set up. ip and details will be added here once live.'}
              </p>
            </div>

            <a
              href={server.inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              {server.displayInvite.toLowerCase()}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="minecraft" className="section mc-hub">
      <div className="container">
        {/* Section Header */}
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="section-eyebrow">
              <Pickaxe size={14} aria-hidden="true" />
              minecraft
            </span>
            <h2 className="section-title">
              {minecraft.serverName.trim()
                ? minecraft.serverName.toLowerCase()
                : 'minecraft'}
            </h2>
          </div>

          <div className="mc-header-badges">
            {minecraft.statusLabel.trim() && (
              <span className={`pill ${statusStyle.pill}`}>
                <span
                  className={`status-dot ${statusStyle.dot}`}
                  aria-hidden="true"
                />
                {minecraft.statusLabel.toLowerCase()}
              </span>
            )}
            {hasVersion && (
              <span className="pill pill-neutral mono">
                v{minecraft.version.toLowerCase()}
              </span>
            )}
            {hasEditions &&
              minecraft.editions.map((edition) => (
                <span key={edition} className="pill pill-fish">
                  {edition.toLowerCase()}
                </span>
              ))}
          </div>
        </div>

        {/* Status Banner + IP Copy Bar */}
        <div className={`mc-connect-panel ${hasIp ? '' : 'is-single'}`}>
          {minecraft.statusNote.trim() && (
            <div className="card card-subtle mc-status-card">
              <div className="mc-status-top">
                <span className="pill pill-yellow">
                  <Compass size={13} aria-hidden="true" />
                  status
                </span>
                {hasVersion && (
                  <span className="pill pill-neutral mono">
                    v{minecraft.version.toLowerCase()}
                  </span>
                )}
              </div>

              <p className="mc-status-note">
                {minecraft.statusNote.toLowerCase()}
              </p>

              <div>
                <a
                  href={server.inviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  {server.displayInvite.toLowerCase()}
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {hasIp && (
            <div className="card mc-ip-stack">
              {hasJavaIp && (
                <div className="mc-ip-box">
                  <div className="mc-ip-info">
                    <span className="mc-ip-edition">
                      <Monitor size={13} aria-hidden="true" />
                      java{hasVersion ? ` · ${minecraft.version.toLowerCase()}` : ''}
                    </span>
                    <div className="mc-ip-value">
                      <span>{minecraft.javaIp}</span>
                    </div>
                  </div>

                  <div className="mc-ip-actions">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('java', minecraft.javaIp, 'java ip')
                      }
                      className={`btn btn-sm ${copiedTarget === 'java' ? 'btn-primary' : 'btn-secondary'}`}
                      aria-label={`copy java ip ${minecraft.javaIp}`}
                    >
                      {copiedTarget === 'java' ? (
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
                </div>
              )}

              {hasBedrockIp && (
                <div className="mc-ip-box">
                  <div className="mc-ip-info">
                    <span className="mc-ip-edition">
                      <Smartphone size={13} aria-hidden="true" />
                      bedrock
                    </span>
                    <div className="mc-ip-value">
                      <span>{minecraft.bedrockIp}</span>
                      {hasBedrockPort && (
                        <span className="mc-port-tag">
                          port {minecraft.bedrockPort}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mc-ip-actions">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'bedrock-ip',
                          minecraft.bedrockIp,
                          'bedrock ip'
                        )
                      }
                      className={`btn btn-sm ${copiedTarget === 'bedrock-ip' ? 'btn-primary' : 'btn-secondary'}`}
                      aria-label={`copy bedrock ip ${minecraft.bedrockIp}`}
                    >
                      {copiedTarget === 'bedrock-ip' ? (
                        <>
                          <Check size={14} aria-hidden="true" />
                          copied
                        </>
                      ) : (
                        <>
                          <Copy size={14} aria-hidden="true" />
                          ip
                        </>
                      )}
                    </button>

                    {hasBedrockPort && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'bedrock-port',
                            minecraft.bedrockPort,
                            'bedrock port'
                          )
                        }
                        className={`btn btn-sm ${copiedTarget === 'bedrock-port' ? 'btn-primary' : 'btn-ghost'}`}
                        aria-label={`copy bedrock port ${minecraft.bedrockPort}`}
                      >
                        {copiedTarget === 'bedrock-port' ? (
                          <>
                            <Check size={14} aria-hidden="true" />
                            copied
                          </>
                        ) : (
                          <>
                            <Copy size={14} aria-hidden="true" />
                            port
                          </>
                        )}
                      </button>
                    )}

                    {bedrockLaunchUrl && (
                      <a
                        href={bedrockLaunchUrl}
                        className="btn btn-secondary btn-sm"
                      >
                        <ExternalLink size={14} aria-hidden="true" />
                        open in minecraft
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Feature Grid */}
        {hasFeatures && (
          <div className="mc-features-grid">
            {minecraft.features.map((feature) => (
              <article key={feature.id} className="card mc-feature-card">
                <div className="mc-feature-icon">
                  {renderFeatureIcon(feature.icon)}
                </div>
                <h3 className="mc-feature-title">
                  {feature.title.toLowerCase()}
                </h3>
                <p className="mc-feature-desc">
                  {feature.description.toLowerCase()}
                </p>
              </article>
            ))}
          </div>
        )}

        {/* Server Gallery */}
        {hasGallery && (
          <>
            <div className="mc-subhead">
              <div>
                <h3 className="mc-subhead-title">gallery</h3>
              </div>

              {galleryTags.length > 2 && (
                <div
                  className="mc-gallery-tabs"
                  role="group"
                  aria-label="filter minecraft gallery"
                >
                  {galleryTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="mc-gallery-chip"
                      aria-pressed={selectedTag === tag}
                      onClick={() => setSelectedTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mc-gallery-grid">
              {visibleGallery.map((item) => {
                const fullIndex = minecraft.gallery.findIndex(
                  (entry) => entry.id === item.id
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="mc-gallery-card"
                    onClick={(event) => {
                      lastFocusedRef.current = event.currentTarget;
                      setLightboxIndex(fullIndex);
                    }}
                    aria-label={`expand ${item.title.toLowerCase()}`}
                  >
                    <div className="mc-gallery-visual">
                      <GalleryArtwork item={item} />
                      <span
                        className="mc-gallery-expand-badge"
                        aria-hidden="true"
                      >
                        <Expand size={14} />
                      </span>
                    </div>

                    <div className="mc-gallery-body">
                      <div className="mc-gallery-meta">
                        <span className="pill pill-neutral">
                          {item.tag.toLowerCase()}
                        </span>
                        <span className="mc-gallery-builder">
                          {item.builder.toLowerCase()}
                        </span>
                      </div>
                      <h4 className="mc-gallery-title">
                        {item.title.toLowerCase()}
                      </h4>
                      <p className="mc-gallery-caption">
                        {item.caption.toLowerCase()}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* How to Join & MC Server Rules */}
        {(hasHowToJoin || hasRules) && (
          <div
            className={`mc-guide-grid ${hasHowToJoin && hasRules ? '' : 'is-single'}`}
          >
            {hasHowToJoin && (
              <div className="card">
                <div className="mc-guide-header">
                  <h3 className="mc-guide-title">
                    <Compass size={17} aria-hidden="true" />
                    how to join
                  </h3>

                  {hasJavaSteps && hasBedrockSteps && (
                    <div
                      className="mc-tablist"
                      role="tablist"
                      aria-label="minecraft edition"
                    >
                      <button
                        type="button"
                        role="tab"
                        id="mc-tab-java"
                        aria-selected={joinTab === 'java'}
                        aria-controls="mc-panel-join"
                        className="mc-tab"
                        onClick={() => setJoinTab('java')}
                      >
                        <Monitor size={14} aria-hidden="true" />
                        java
                      </button>
                      <button
                        type="button"
                        role="tab"
                        id="mc-tab-bedrock"
                        aria-selected={joinTab === 'bedrock'}
                        aria-controls="mc-panel-join"
                        className="mc-tab"
                        onClick={() => setJoinTab('bedrock')}
                      >
                        <Smartphone size={14} aria-hidden="true" />
                        bedrock
                      </button>
                    </div>
                  )}
                </div>

                <div
                  id="mc-panel-join"
                  role="tabpanel"
                  aria-labelledby={
                    joinTab === 'java' ? 'mc-tab-java' : 'mc-tab-bedrock'
                  }
                >
                  <ol className="mc-steps-list">
                    {joinSteps.map((step, index) => (
                      <li key={`${joinTab}-${index}`} className="mc-step-item">
                        <span className="mc-step-num">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="mc-step-text">
                          {step.toLowerCase()}
                        </span>
                      </li>
                    ))}
                  </ol>

                  {((joinTab === 'java' && hasJavaIp) ||
                    (joinTab === 'bedrock' && hasBedrockIp)) && (
                    <div className="mc-guide-footnote">
                      <span>
                        address:{' '}
                        <strong className="mono">
                          {joinTab === 'java'
                            ? minecraft.javaIp
                            : hasBedrockPort
                              ? `${minecraft.bedrockIp}:${minecraft.bedrockPort}`
                              : minecraft.bedrockIp}
                        </strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          handleCopy(
                            joinTab === 'java' ? 'java' : 'bedrock-ip',
                            joinTab === 'java'
                              ? minecraft.javaIp
                              : minecraft.bedrockIp,
                            joinTab === 'java' ? 'java ip' : 'bedrock ip'
                          )
                        }
                      >
                        <Copy size={13} aria-hidden="true" />
                        copy address
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasRules && (
              <div className="card">
                <div className="mc-guide-header">
                  <h3 className="mc-guide-title">
                    <ShieldCheck size={17} aria-hidden="true" />
                    server rules
                  </h3>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={toggleAllRules}
                  >
                    {allRulesOpen ? 'collapse all' : 'expand all'}
                  </button>
                </div>

                <div className="mc-rules-list">
                  {minecraft.rules.map((rule, index) => {
                    const isOpen = openRuleIds.includes(rule.id);
                    const panelId = `mc-rule-panel-${rule.id}`;
                    return (
                      <div key={rule.id} className="mc-rule-item">
                        <button
                          type="button"
                          className="mc-rule-trigger"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggleRule(rule.id)}
                        >
                          <span className="mc-rule-trigger-left">
                            <span className="mc-rule-index">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <span>{rule.title.toLowerCase()}</span>
                          </span>
                          <ChevronDown
                            size={16}
                            aria-hidden="true"
                            className={`mc-rule-chevron ${isOpen ? 'is-open' : ''}`}
                          />
                        </button>

                        {isOpen && (
                          <div id={panelId} className="mc-rule-panel">
                            {rule.description.toLowerCase()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {activeLightboxItem && lightboxIndex !== null && (
        <div
          className="mc-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-lightbox-heading"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            ref={lightboxDialogRef}
            className="mc-lightbox-dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mc-lightbox-visual">
              <GalleryArtwork item={activeLightboxItem} />
              <button
                ref={closeButtonRef}
                type="button"
                className="btn btn-icon mc-lightbox-close"
                aria-label="close preview"
                onClick={() => setLightboxIndex(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mc-lightbox-content">
              <div className="mc-lightbox-head">
                <div>
                  <h3 id="mc-lightbox-heading" className="mc-lightbox-title">
                    {activeLightboxItem.title.toLowerCase()}
                  </h3>
                  <p className="mc-gallery-builder" style={{ marginTop: 4 }}>
                    by {activeLightboxItem.builder.toLowerCase()}
                  </p>
                </div>
                <span className="pill pill-yellow">
                  {activeLightboxItem.tag.toLowerCase()}
                </span>
              </div>

              <p className="mc-lightbox-caption">
                {activeLightboxItem.caption.toLowerCase()}
              </p>

              <div className="mc-lightbox-nav">
                <span
                  className="mono text-muted"
                  style={{ fontSize: '0.8rem' }}
                >
                  {lightboxIndex + 1} / {minecraft.gallery.length}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + minecraft.gallery.length) %
                          minecraft.gallery.length
                      )
                    }
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    prev
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex + 1) % minecraft.gallery.length
                      )
                    }
                  >
                    next
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={16} aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}
    </section>
  );
}
