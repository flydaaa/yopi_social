import { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Gift,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useCooldown } from '../hooks/useCooldown';
import { useCountdown } from '../hooks/useCountdown';
import { LIVE_ENDPOINT } from '../live/community';
import { isTimeoutError, postJsonWithTimeout } from '../forms/endpoint';
import { HANDLE_FEEDBACK, normalizeDiscordHandle } from '../forms/handle';
import { containsProfanity } from '../forms/profanity';
import { validateHandle } from '../forms/validation';
import type { FieldErrors } from '../forms/types';
import '../styles/forms.css';
import '../styles/santa.css';

const COOLDOWN_SECONDS = 5;
const WISH_MIN_LENGTH = 3;
const WISH_MAX_LENGTH = 500;

const ID_FEEDBACK = {
  field: 'we could not find that user id in the yopi discord server. check it and try again.',
  message:
    'we could not find that user id in the yopi discord server. copy your own user id again, or use your discord username.',
} as const;

interface SantaReply {
  ok?: unknown;
  error?: unknown;
  retryAfter?: unknown;
}

function validateSantaForm(handle: string, wish: string): FieldErrors {
  const errors: FieldErrors = {};

  const handleError = validateHandle(handle);
  if (handleError) errors.discordUsername = handleError;

  const trimmed = wish.trim();
  if (!trimmed) {
    errors.wish = 'tell santa what you want for christmas.';
  } else if (trimmed.length < WISH_MIN_LENGTH) {
    errors.wish = 'write a little more than that.';
  } else if (trimmed.length > WISH_MAX_LENGTH) {
    errors.wish = `keep your wish under ${WISH_MAX_LENGTH} characters.`;
  } else if (containsProfanity(trimmed)) {
    errors.wish = 'this cannot contain swears.';
  }

  return errors;
}

function formatCloseDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'soon';
  return date
    .toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    .toLowerCase();
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

export function SantaPortal() {
  const baseId = useId();
  const [handle, setHandle] = useState('');
  const [wish, setWish] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showIdHelper, setShowIdHelper] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [closedByServer, setClosedByServer] = useState(false);
  const cooldown = useCooldown();
  const formRef = useRef<HTMLFormElement | null>(null);

  const closesAt = siteConfig.santa.closesAt;
  const countdown = useCountdown(closesAt);
  const isClosed = countdown.isExpired || closedByServer;

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      firstInvalid?.focus();
      firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const clearFieldError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || cooldown.isCoolingDown || isClosed) return;

    setSubmitError(null);

    const validationErrors = validateSantaForm(handle, wish);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      focusFirstInvalid();
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await postJsonWithTimeout(`${LIVE_ENDPOINT}/santa`, {
        handle: normalizeDiscordHandle(handle),
        wish: wish.trim(),
      });

      let data: SantaReply = {};
      try {
        data = (await response.json()) as SantaReply;
      } catch {
        // fall through to the status-based message
      }

      if (response.ok && data.ok === true) {
        setSent(true);
        setHandle('');
        setWish('');
        setShowIdHelper(false);
        cooldown.start(COOLDOWN_SECONDS);
        return;
      }

      const code = typeof data.error === 'string' ? data.error : '';

      if (code === 'not_found_id') {
        setErrors({ discordUsername: ID_FEEDBACK.field });
        setShowIdHelper(true);
        setSubmitError(ID_FEEDBACK.message);
        focusFirstInvalid();
        return;
      }

      if (code === 'not_found' || code === 'invalid_username' || code === 'lookup_unavailable') {
        const key =
          code === 'not_found' ? 'not_found' : code === 'invalid_username' ? 'invalid' : 'unavailable';
        setErrors({ discordUsername: HANDLE_FEEDBACK[key].field });
        setShowIdHelper(true);
        setSubmitError(HANDLE_FEEDBACK[key].message);
        focusFirstInvalid();
        return;
      }

      if (code === 'invalid_wish') {
        setErrors({ wish: `enter a wish up to ${WISH_MAX_LENGTH} characters.` });
        setSubmitError('santa could not read that wish. check it and try again.');
        focusFirstInvalid();
        return;
      }

      if (code === 'santa_closed') {
        setClosedByServer(true);
        return;
      }

      if (code === 'too_many_letters') {
        const wait =
          typeof data.retryAfter === 'number' && Number.isFinite(data.retryAfter)
            ? Math.max(1, Math.ceil(data.retryAfter))
            : 30;
        setSubmitError(`santa needs a moment before the next letter. wait ${wait}s and try again.`);
        return;
      }

      if (code === 'santa_unavailable') {
        setSubmitError("santa's mailbox is not open right now. try again in a minute.");
        return;
      }

      if (code === 'forbidden_origin') {
        setSubmitError('this page cannot send letters from here. open yopi.social/santa and try again.');
        return;
      }

      setSubmitError('could not send your letter to santa right now. try again in a minute.');
    } catch (err) {
      if (isTimeoutError(err)) {
        setSubmitError('santa took too long to answer. try again in a moment.');
      } else {
        setSubmitError('could not reach santa right now. check your connection and try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setSent(false);
    setSubmitError(null);
    setErrors({});
  };

  const headingId = `${baseId}-heading`;
  const handleId = `${baseId}-handle`;
  const wishId = `${baseId}-wish`;
  const handleErrorId = `${baseId}-handle-err`;
  const handleHintId = `${baseId}-handle-hint`;
  const wishErrorId = `${baseId}-wish-err`;
  const wishHintId = `${baseId}-wish-hint`;
  const idHelperPanelId = `${baseId}-userid-helper`;

  return (
    <section id="santa" className="section santa-section" aria-labelledby={headingId}>
      <div className="container">
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="section-eyebrow santa-eyebrow">
              <Snowflake size={14} aria-hidden="true" />
              limited time · christmas
            </span>
            <h2 id={headingId} className="section-title">
              letters to santa
            </h2>
            <p className="section-subtitle">
              tell santa what you want for christmas. leave your discord name and your wish, and
              santa's elves will take it from there.
            </p>
          </div>

          <div className="santa-header-pills">
            <span className={`pill ${isClosed ? 'pill-neutral' : 'santa-pill-open'}`}>
              <span
                className={`status-dot ${isClosed ? 'status-dot-warm' : 'status-dot-live'}`}
                aria-hidden="true"
              />
              {isClosed ? 'closed for the season' : 'open · limited time'}
            </span>
          </div>
        </div>

        <div className="forms-layout">
          <div className="card forms-main-card santa-main-card">
            <div>
              {submitError && !isClosed && (
                <div className="forms-alert-error" role="alert">
                  <AlertCircle size={18} className="forms-alert-error-icon" aria-hidden="true" />
                  <div>
                    <div className="forms-alert-title">could not send your letter</div>
                    <div>{submitError}</div>
                  </div>
                </div>
              )}

              {isClosed ? (
                <div className="forms-result-card" role="status">
                  <div className="forms-result-head">
                    <span
                      className="forms-result-icon santa-result-icon-closed"
                      aria-hidden="true"
                    >
                      <Snowflake size={22} />
                    </span>
                    <div>
                      <h3 className="forms-result-title">santa's mailbox is closed.</h3>
                      <p className="forms-result-desc">
                        letters to santa are only open for a limited time around christmas. check
                        back in december.
                      </p>
                    </div>
                  </div>
                </div>
              ) : sent ? (
                <div className="forms-result-card" role="status" aria-live="polite">
                  <div className="forms-result-head">
                    <span className="forms-result-icon santa-result-icon" aria-hidden="true">
                      <CheckCircle2 size={22} />
                    </span>
                    <div>
                      <h3 className="forms-result-title">letter sent to santa.</h3>
                      <p className="forms-result-desc">
                        santa got your wish. keep your fingers crossed, and have a happy holiday.
                      </p>
                    </div>
                  </div>

                  <div className="forms-result-controls">
                    <div />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleReset}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>write another letter</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form ref={formRef} className="forms-fields" onSubmit={handleSubmit} noValidate>
                  <div className="field">
                    <div className="forms-label-row">
                      <label htmlFor={handleId} className="label">
                        discord username or discord id{' '}
                        <span className="forms-required-mark" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <button
                        type="button"
                        className="forms-helper-toggle"
                        aria-expanded={showIdHelper}
                        aria-controls={idHelperPanelId}
                        onClick={() => setShowIdHelper((v) => !v)}
                      >
                        <HelpCircle size={13} aria-hidden="true" />
                        <span>how to find my id?</span>
                      </button>
                    </div>
                    <input
                      id={handleId}
                      name="discordHandle"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="username or 17–20 digit id"
                      className={`input ${errors.discordUsername ? 'input-error' : ''}`}
                      value={handle}
                      onChange={(e) => {
                        clearFieldError('discordUsername');
                        setHandle(e.target.value);
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(errors.discordUsername)}
                      aria-describedby={errors.discordUsername ? handleErrorId : handleHintId}
                    />
                    {errors.discordUsername ? (
                      <span id={handleErrorId} className="field-error" role="alert">
                        {errors.discordUsername}
                      </span>
                    ) : (
                      <span id={handleHintId} className="field-hint">
                        your exact discord username or id works if you are in the yopi server.
                      </span>
                    )}
                  </div>

                  {showIdHelper && (
                    <div id={idHelperPanelId} className="forms-id-helper">
                      <div className="forms-id-helper-title">
                        <HelpCircle size={14} aria-hidden="true" />
                        <span>how to find your user id</span>
                      </div>
                      <ol>
                        <li>
                          open discord <strong>settings → advanced</strong> and turn on{' '}
                          <strong>developer mode</strong>.
                        </li>
                        <li>
                          right-click your profile (or tap the <strong>you</strong> tab on mobile).
                        </li>
                        <li>
                          click <strong>copy user id</strong> and paste it above.
                        </li>
                      </ol>
                    </div>
                  )}

                  <div className="field">
                    <div className="forms-label-row">
                      <label htmlFor={wishId} className="label">
                        what do you want for christmas?{' '}
                        <span className="forms-required-mark" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <span className="santa-wish-count mono" aria-hidden="true">
                        {wish.length} / {WISH_MAX_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id={wishId}
                      name="wish"
                      rows={5}
                      maxLength={WISH_MAX_LENGTH}
                      placeholder="a new keyboard, nitro, minecraft ranks, world peace..."
                      className={`textarea santa-wish-input ${errors.wish ? 'input-error' : ''}`}
                      value={wish}
                      onChange={(e) => {
                        clearFieldError('wish');
                        setWish(e.target.value);
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(errors.wish)}
                      aria-describedby={errors.wish ? wishErrorId : wishHintId}
                    />
                    {errors.wish ? (
                      <span id={wishErrorId} className="field-error" role="alert">
                        {errors.wish}
                      </span>
                    ) : (
                      <span id={wishHintId} className="field-hint">
                        one wish or a whole list, santa reads every letter.
                      </span>
                    )}
                  </div>

                  <div className="forms-footer">
                    <span className="forms-footer-note">
                      <Clock size={14} aria-hidden="true" />
                      {cooldown.isCoolingDown
                        ? `wait ${cooldown.secondsLeft}s before sending again.`
                        : 'sent privately to santa.'}
                    </span>

                    <div className="forms-actions">
                      <button
                        type="submit"
                        className="btn santa-submit"
                        disabled={isSubmitting || cooldown.isCoolingDown}
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 size={16} className="forms-spinner" aria-hidden="true" />
                            <span>sending…</span>
                          </>
                        ) : cooldown.isCoolingDown ? (
                          <span>wait {cooldown.secondsLeft}s</span>
                        ) : (
                          <>
                            <Send size={15} aria-hidden="true" />
                            <span>send letter to santa</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>

          <aside className="forms-sidebar" aria-label="santa info">
            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Gift size={17} className="santa-side-icon" aria-hidden="true" />
                <span>santa's mailbox</span>
              </h3>

              {isClosed ? (
                <p className="santa-countdown-closed">
                  closed for the season. letters reopen next december.
                </p>
              ) : (
                <>
                  <div
                    className="santa-countdown"
                    aria-label={`letters close in ${countdown.formatted}`}
                  >
                    <div className="santa-countdown-unit">
                      <span className="santa-countdown-num">{padTwo(countdown.days)}</span>
                      <span className="santa-countdown-key">days</span>
                    </div>
                    <div className="santa-countdown-unit">
                      <span className="santa-countdown-num">{padTwo(countdown.hours)}</span>
                      <span className="santa-countdown-key">hrs</span>
                    </div>
                    <div className="santa-countdown-unit">
                      <span className="santa-countdown-num">{padTwo(countdown.minutes)}</span>
                      <span className="santa-countdown-key">min</span>
                    </div>
                    <div className="santa-countdown-unit">
                      <span className="santa-countdown-num">{padTwo(countdown.seconds)}</span>
                      <span className="santa-countdown-key">sec</span>
                    </div>
                  </div>
                  <p className="santa-countdown-note">
                    letters close <span className="mono">{formatCloseDate(closesAt)}</span> your
                    time. santa stops reading after that.
                  </p>
                </>
              )}
            </div>

            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Sparkles size={17} className="santa-side-icon" aria-hidden="true" />
                <span>how it works</span>
              </h3>
              <ul className="forms-checklist">
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>write what you want for christmas.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>
                    use your exact discord username or your numeric id, so santa knows who asked.
                  </span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>letters go privately to santa's inbox.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>this page is only open for a limited time.</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
