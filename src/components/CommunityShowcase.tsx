import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Gamepad2,
  Gift,
  Image as ImageIcon,
  Maximize2,
  MessageCircle,
  Mic,
  Pickaxe,
  Sparkles,
  X,
} from 'lucide-react';
import {
  siteConfig,
  type AccentTone,
  type CommunityHighlight,
  type GalleryItem,
} from '../config/siteConfig';
import '../styles/community.css';

function renderHighlightIcon(icon: CommunityHighlight['icon']) {
  switch (icon) {
    case 'mic':
      return <Mic size={18} aria-hidden="true" />;
    case 'message':
      return <MessageCircle size={18} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles size={18} aria-hidden="true" />;
    case 'crown':
      return <Crown size={18} aria-hidden="true" />;
  }
}

function renderGalleryCategoryIcon(category: string) {
  const normalized = category.toLowerCase();
  if (normalized.includes('game')) return <Gamepad2 size={20} aria-hidden="true" />;
  if (normalized.includes('minecraft') || normalized.includes('smp')) {
    return <Pickaxe size={20} aria-hidden="true" />;
  }
  if (normalized.includes('giveaway')) return <Gift size={20} aria-hidden="true" />;
  return <Camera size={20} aria-hidden="true" />;
}

function getTonePillClass(tone: AccentTone): string {
  switch (tone) {
    case 'yellow':
      return 'pill-yellow';
    case 'brown':
      return 'pill-brown';
    case 'fish':
      return 'pill-fish';
  }
}

interface GalleryMediaProps {
  item: GalleryItem;
  hasImageError: boolean;
  onImageError: (id: string) => void;
}

function GalleryMedia({ item, hasImageError, onImageError }: GalleryMediaProps) {
  const imageUrl = item.imageUrl?.trim();
  const canShowImage = Boolean(imageUrl && !hasImageError);

  if (canShowImage && imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={item.title.toLowerCase()}
        loading="lazy"
        onError={() => onImageError(item.id)}
      />
    );
  }

  return (
    <div className={`gallery-placeholder gallery-placeholder-${item.accentTone}`}>
      <div className="gallery-placeholder-icon">
        {renderGalleryCategoryIcon(item.category)}
      </div>
    </div>
  );
}

export function CommunityShowcase() {
  const { communityHighlights, memberPerks, galleryItems } = siteConfig;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const isEmpty =
    communityHighlights.length === 0 &&
    memberPerks.length === 0 &&
    galleryItems.length === 0;

  const activeItem = activeIndex !== null ? galleryItems[activeIndex] ?? null : null;

  const markImageFailed = (id: string) => {
    setFailedImageIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const openLightbox = (index: number, button: HTMLButtonElement) => {
    triggerRef.current = button;
    setActiveIndex(index);
  };

  const closeLightbox = () => {
    setActiveIndex(null);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  };

  useEffect(() => {
    if (activeIndex === null) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveIndex(null);
        window.requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      } else if (event.key === 'ArrowRight' && galleryItems.length > 1) {
        event.preventDefault();
        setActiveIndex((prev) =>
          prev === null ? null : (prev + 1) % galleryItems.length
        );
      } else if (event.key === 'ArrowLeft' && galleryItems.length > 1) {
        event.preventDefault();
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + galleryItems.length) % galleryItems.length
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeIndex, galleryItems.length]);

  if (isEmpty) {
    return null;
  }

  const showPrev = () => {
    if (galleryItems.length <= 1) return;
    setActiveIndex((prev) =>
      prev === null ? null : (prev - 1 + galleryItems.length) % galleryItems.length
    );
  };

  const showNext = () => {
    if (galleryItems.length <= 1) return;
    setActiveIndex((prev) =>
      prev === null ? null : (prev + 1) % galleryItems.length
    );
  };

  return (
    <section id="community" className="section section-tight" aria-labelledby="community-heading">
      <div className="container">
        <div className="section-header" style={{ marginBottom: 28 }}>
          <h2 id="community-heading" className="section-title">
            community
          </h2>
        </div>

        <div className="community-stack">
          {communityHighlights.length > 0 && (
            <div>
              <div className="comm-subhead">
                <h3 className="comm-subhead-title">
                  <Sparkles size={17} aria-hidden="true" />
                  highlights
                </h3>
              </div>

              <div className="vibe-grid">
                {communityHighlights.map((highlight) => (
                  <article key={highlight.id} className="card card-interactive vibe-card">
                    <div className="vibe-card-top">
                      <div className="vibe-icon-box">{renderHighlightIcon(highlight.icon)}</div>
                      {highlight.tag && (
                        <span className="pill pill-neutral">{highlight.tag.toLowerCase()}</span>
                      )}
                    </div>
                    <h4 className="vibe-card-title">{highlight.title.toLowerCase()}</h4>
                    <p className="vibe-card-desc">{highlight.description.toLowerCase()}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {memberPerks.length > 0 && (
            <div>
              <div className="comm-subhead">
                <h3 className="comm-subhead-title">
                  <Award size={17} aria-hidden="true" />
                  perks &amp; roles
                </h3>
              </div>

              <div className="perks-grid">
                {memberPerks.map((tier) => (
                  <article
                    key={tier.id}
                    className={`card perk-card perk-card-${tier.badgeTone}`}
                  >
                    <div className="perk-card-head">
                      <div className="perk-card-title-row">
                        <h4 className="perk-card-role">{tier.role.toLowerCase()}</h4>
                        <span className={`pill ${getTonePillClass(tier.badgeTone)}`}>role</span>
                      </div>
                      {tier.subtitle && (
                        <p className="perk-card-subtitle">{tier.subtitle.toLowerCase()}</p>
                      )}
                    </div>

                    <ul className="perk-list">
                      {tier.perks.map((perk) => (
                        <li key={perk} className="perk-list-item">
                          <Check className="perk-check" aria-hidden="true" />
                          <span>{perk.toLowerCase()}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          )}

          {galleryItems.length > 0 && (
            <div>
              <div className="comm-subhead">
                <h3 className="comm-subhead-title">
                  <ImageIcon size={17} aria-hidden="true" />
                  moments
                </h3>
              </div>

              <div className="gallery-grid">
                {galleryItems.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    className="card card-interactive gallery-card"
                    onClick={(e) => openLightbox(index, e.currentTarget)}
                    aria-label={`open moment: ${item.title.toLowerCase()}`}
                  >
                    <div className="gallery-thumb">
                      <GalleryMedia
                        item={item}
                        hasImageError={Boolean(failedImageIds[item.id])}
                        onImageError={markImageFailed}
                      />
                      <span
                        className={`pill ${getTonePillClass(
                          item.accentTone
                        )} gallery-thumb-badge`}
                      >
                        {item.category.toLowerCase()}
                      </span>
                      <span className="gallery-expand-chip" aria-hidden="true">
                        <Maximize2 size={13} />
                      </span>
                    </div>

                    <div className="gallery-body">
                      <h4 className="gallery-title">{item.title.toLowerCase()}</h4>
                      <p className="gallery-caption">{item.caption.toLowerCase()}</p>
                      <span className="gallery-author">by {item.author.toLowerCase()}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {activeItem && activeIndex !== null && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lightbox-title"
          aria-describedby="lightbox-caption"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          <div className="lightbox-dialog">
            <div className="lightbox-header">
              <div className="lightbox-header-meta">
                <span className={`pill ${getTonePillClass(activeItem.accentTone)}`}>
                  {activeItem.category.toLowerCase()}
                </span>
                <span className="lightbox-counter">
                  {activeIndex + 1} / {galleryItems.length}
                </span>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={closeLightbox}
                aria-label="close preview"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="lightbox-media">
              <GalleryMedia
                item={activeItem}
                hasImageError={Boolean(failedImageIds[activeItem.id])}
                onImageError={markImageFailed}
              />
            </div>

            <div className="lightbox-content">
              <h3 id="lightbox-title" className="lightbox-title">
                {activeItem.title.toLowerCase()}
              </h3>
              <p id="lightbox-caption" className="lightbox-caption">
                {activeItem.caption.toLowerCase()}
              </p>
            </div>

            <div className="lightbox-footer">
              <span className="mono text-muted" style={{ fontSize: '0.82rem' }}>
                by {activeItem.author.toLowerCase()}
              </span>

              {galleryItems.length > 1 && (
                <div className="lightbox-nav">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={showPrev}
                    aria-label="previous moment"
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    <span>prev</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={showNext}
                    aria-label="next moment"
                  >
                    <span>next</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
