import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Clock,
  HelpCircle,
  Instagram,
  Loader2,
  Megaphone,
  Music2,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useCooldown } from '../hooks/useCooldown';
import { LIVE_ENDPOINT } from '../live/community';
import { isTimeoutError, postJsonWithTimeout } from '../forms/endpoint';
import { HANDLE_FEEDBACK, normalizeDiscordHandle } from '../forms/handle';
import { containsProfanity } from '../forms/profanity';
import { validateHandle } from '../forms/validation';
import type { FieldErrors } from '../forms/types';
import '../styles/forms.css';
import '../styles/media.css';

const COOLDOWN_SECONDS = 5;
const ABOUT_MIN_LENGTH = 20;
const ABOUT_MAX_LENGTH = 600;
const PROFILE_MAX_LENGTH = 120;
const EXAMPLE_MAX_LENGTH = 300;

const ID_FEEDBACK = {
  field: 'we could not find that user id in the yopi discord server. check it and try again.',
  message:
    'we could not find that user id in the yopi discord server. copy your own user id again, or use your discord username.',
} as const;

interface MediaReply {
  ok?: unknown;
  error?: unknown;
  retryAfter?: unknown;
}

interface MediaValues {
  discordUsername: string;
  tiktok: boolean;
  instagram: boolean;
  tiktokProfile: string;
  instagramProfile: string;
  example: string;
  about: string;
}

const INITIAL_VALUES: MediaValues = {
  discordUsername: '',
  tiktok: false,
  instagram: false,
  tiktokProfile: '',
  instagramProfile: '',
  example: '',
  about: '',
};

/** accept "https://tiktok.com/@you", "tiktok.com/@you" or "www.instagram.com/you". */
function looksLikeLink(value: string): boolean {
  const clean = value.trim();
  if (!clean || /\s/.test(clean)) return false;
  if (/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(clean)) return true;
  return /^(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(clean);
}

function withScheme(value: string): string {
  const clean = value.trim();
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
}

function validateMediaForm(values: MediaValues): FieldErrors {
  const errors: FieldErrors = {};

  const handleError = validateHandle(values.discordUsername);
  if (handleError) errors.discordUsername = handleError;

  if (!values.tiktok && !values.instagram) {
    errors.platforms = 'pick at least one: tiktok or instagram.';
  }

  if (values.tiktok) {
    const profile = values.tiktokProfile.trim();
    if (!profile) {
      errors.tiktokProfile = 'add your tiktok username or a link to your profile.';
    } else if (profile.length > PROFILE_MAX_LENGTH) {
      errors.tiktokProfile = `keep this under ${PROFILE_MAX_LENGTH} characters.`;
    }
  }

  if (values.instagram) {
    const profile = values.instagramProfile.trim();
    if (!profile) {
      errors.instagramProfile = 'add your instagram username or a link to your profile.';
    } else if (profile.length > PROFILE_MAX_LENGTH) {
      errors.instagramProfile = `keep this under ${PROFILE_MAX_LENGTH} characters.`;
    }
  }

  const example = values.example.trim();
  if (example) {
    if (example.length > EXAMPLE_MAX_LENGTH) {
      errors.example = `keep this under ${EXAMPLE_MAX_LENGTH} characters.`;
    } else if (!looksLikeLink(example)) {
      errors.example = 'enter a full link, like https://tiktok.com/@you/video/123.';
    }
  }

  const about = values.about.trim();
  if (!about) {
    errors.about = 'tell us what you post and what you would make for yopi.';
  } else if (about.length < ABOUT_MIN_LENGTH) {
    errors.about = `write at least ${ABOUT_MIN_LENGTH} characters.`;
  } else if (about.length > ABOUT_MAX_LENGTH) {
    errors.about = `keep this under ${ABOUT_MAX_LENGTH} characters.`;
  } else if (containsProfanity(about)) {
    errors.about = 'this cannot contain swears.';
  }

  return errors;
}

const FIELD_ORDER = [
  'discordUsername',
  'platforms',
  'tiktokProfile',
  'instagramProfile',
  'example',
  'about',
] as const;

const FIELD_SELECTORS: Record<(typeof FIELD_ORDER)[number], string> = {
  discordUsername: '[name="discordHandle"]',
  platforms: '.media-platform-grid',
  tiktokProfile: '[name="tiktokProfile"]',
  instagramProfile: '[name="instagramProfile"]',
  example: '[name="example"]',
  about: '[name="about"]',
};

/** bring the first field with an error into view, and put the cursor there. */
function focusFirstError(fieldErrors: FieldErrors) {
  const first = FIELD_ORDER.find((field) => fieldErrors[field]);
  if (!first) return;
  window.requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`#media ${FIELD_SELECTORS[first]}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.focus({ preventScroll: true });
    }
  });
}

export function MediaPortal() {
  const baseId = useId();
  const [values, setValues] = useState<MediaValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showIdHelper, setShowIdHelper] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const cooldown = useCooldown();
  const resultRef = useRef<HTMLDivElement | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);

  // the form is tall, so bring the short result card into view when it replaces it
  useEffect(() => {
    if (sent) resultRef.current?.scrollIntoView({ block: 'center' });
  }, [sent]);

  useEffect(() => {
    if (submitError) alertRef.current?.scrollIntoView({ block: 'center' });
  }, [submitError]);

  const clearFieldError = (field: string) => {
    if (!errors[field]) return;
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const update = (patch: Partial<MediaValues>, clear?: string) => {
    if (clear) clearFieldError(clear);
    setValues((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || cooldown.isCoolingDown) return;

    setSubmitError(null);

    const validationErrors = validateMediaForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      focusFirstError(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    const platforms = [
      ...(values.tiktok ? ['tiktok'] : []),
      ...(values.instagram ? ['instagram'] : []),
    ];

    try {
      const response = await postJsonWithTimeout(`${LIVE_ENDPOINT}/media`, {
        handle: normalizeDiscordHandle(values.discordUsername),
        platforms,
        tiktok: values.tiktok ? values.tiktokProfile.trim() : '',
        instagram: values.instagram ? values.instagramProfile.trim() : '',
        example: values.example.trim() ? withScheme(values.example) : '',
        about: values.about.trim(),
      });

      let data: MediaReply = {};
      try {
        data = (await response.json()) as MediaReply;
      } catch {
        // fall through to the status-based message
      }

      if (response.ok && data.ok === true) {
        setSent(true);
        setValues(INITIAL_VALUES);
        setShowIdHelper(false);
        cooldown.start(COOLDOWN_SECONDS);
        return;
      }

      const code = typeof data.error === 'string' ? data.error : '';

      if (code === 'not_found_id') {
        setErrors({ discordUsername: ID_FEEDBACK.field });
        setShowIdHelper(true);
        setSubmitError(ID_FEEDBACK.message);
        return;
      }

      if (code === 'not_found' || code === 'invalid_username' || code === 'lookup_unavailable') {
        const key =
          code === 'not_found' ? 'not_found' : code === 'invalid_username' ? 'invalid' : 'unavailable';
        setErrors({ discordUsername: HANDLE_FEEDBACK[key].field });
        setShowIdHelper(true);
        setSubmitError(HANDLE_FEEDBACK[key].message);
        return;
      }

      if (code === 'invalid_application') {
        setSubmitError('some answers could not be read. check the form and try again.');
        return;
      }

      if (code === 'too_many_applications') {
        const wait =
          typeof data.retryAfter === 'number' && Number.isFinite(data.retryAfter)
            ? Math.max(1, Math.ceil(data.retryAfter))
            : 30;
        setSubmitError(
          `the media team needs a moment before the next application. wait ${wait}s and try again.`
        );
        return;
      }

      if (code === 'media_unavailable') {
        setSubmitError('media applications are not open right now. try again in a minute.');
        return;
      }

      if (code === 'forbidden_origin') {
        setSubmitError('this page cannot send applications from here. open yopi.social/media and try again.');
        return;
      }

      setSubmitError('could not send your application right now. try again in a minute.');
    } catch (err) {
      if (isTimeoutError(err)) {
        setSubmitError('the media team took too long to answer. try again in a moment.');
      } else {
        setSubmitError('could not reach the media team right now. check your connection and try again.');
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
  const handleErrorId = `${baseId}-handle-err`;
  const handleHintId = `${baseId}-handle-hint`;
  const idHelperPanelId = `${baseId}-userid-helper`;
  const platformsLabelId = `${baseId}-platforms`;
  const tiktokId = `${baseId}-tiktok`;
  const tiktokErrorId = `${baseId}-tiktok-err`;
  const tiktokHintId = `${baseId}-tiktok-hint`;
  const instagramId = `${baseId}-instagram`;
  const instagramErrorId = `${baseId}-instagram-err`;
  const instagramHintId = `${baseId}-instagram-hint`;
  const exampleId = `${baseId}-example`;
  const exampleErrorId = `${baseId}-example-err`;
  const exampleHintId = `${baseId}-example-hint`;
  const aboutId = `${baseId}-about`;
  const aboutErrorId = `${baseId}-about-err`;
  const aboutHintId = `${baseId}-about-hint`;
  const bothPlatforms = values.tiktok && values.instagram;

  return (
    <section id="media" className="section media-section" aria-labelledby={headingId}>
      <div className="container">
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="section-eyebrow media-eyebrow">
              <Megaphone size={14} aria-hidden="true" />
              tiktok + instagram
            </span>
            <h2 id={headingId} className="section-title">
              media team application
            </h2>
            <p className="section-subtitle">
              join the yopi media team and post about yopi on tiktok or instagram. tell us where
              you post and what you make.
            </p>
          </div>

          <div className="media-header-pills">
            <span className="pill pill-yellow">
              <span className="status-dot status-dot-live" aria-hidden="true" />
              open
            </span>
            <span className="pill pill-neutral">tiktok · instagram</span>
          </div>
        </div>

        <div className="forms-layout">
          <div className="card forms-main-card media-main-card">
            <div>
              {submitError && (
                <div className="forms-alert-error" role="alert" ref={alertRef}>
                  <AlertCircle size={18} className="forms-alert-error-icon" aria-hidden="true" />
                  <div>
                    <div className="forms-alert-title">could not send your application</div>
                    <div>{submitError}</div>
                  </div>
                </div>
              )}

              {sent ? (
                <div className="forms-result-card" role="status" aria-live="polite" ref={resultRef}>
                  <div className="forms-result-head">
                    <span className="forms-result-icon media-result-icon" aria-hidden="true">
                      <CheckCircle2 size={22} />
                    </span>
                    <div>
                      <h3 className="forms-result-title">media application sent.</h3>
                      <p className="forms-result-desc">
                        the media team got your application. staff will follow up with you on
                        discord.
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
                      <span>submit another</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form className="forms-fields" onSubmit={handleSubmit} noValidate>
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
                      value={values.discordUsername}
                      onChange={(e) => update({ discordUsername: e.target.value }, 'discordUsername')}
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
                    <span id={platformsLabelId} className="label">
                      where do you post?{' '}
                      <span className="forms-required-mark" aria-hidden="true">
                        *
                      </span>
                    </span>
                    <div
                      className="media-platform-grid"
                      role="group"
                      aria-labelledby={platformsLabelId}
                    >
                      <label
                        className={`media-platform-option${values.tiktok ? ' media-platform-option-on' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="media-platform-input"
                          checked={values.tiktok}
                          onChange={(e) => update({ tiktok: e.target.checked }, 'platforms')}
                        />
                        <span className="media-platform-icon" aria-hidden="true">
                          <Music2 size={17} />
                        </span>
                        <span className="media-platform-text">
                          <span className="media-platform-name">tiktok</span>
                          <span className="media-platform-sub">short videos and edits</span>
                        </span>
                      </label>

                      <label
                        className={`media-platform-option${values.instagram ? ' media-platform-option-on' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="media-platform-input"
                          checked={values.instagram}
                          onChange={(e) => update({ instagram: e.target.checked }, 'platforms')}
                        />
                        <span className="media-platform-icon" aria-hidden="true">
                          <Instagram size={17} />
                        </span>
                        <span className="media-platform-text">
                          <span className="media-platform-name">instagram</span>
                          <span className="media-platform-sub">reels, posts and stories</span>
                        </span>
                      </label>
                    </div>
                    {errors.platforms ? (
                      <span className="field-error" role="alert">
                        {errors.platforms}
                      </span>
                    ) : (
                      <span className="field-hint">
                        pick one or both. we will look at these accounts with your application.
                      </span>
                    )}
                  </div>

                  {(values.tiktok || values.instagram) && (
                    <div
                      className={`forms-grid-2 media-platform-fields${
                        bothPlatforms ? '' : ' media-platform-fields-single'
                      }`}
                    >
                      {values.tiktok && (
                        <div className="field">
                          <label htmlFor={tiktokId} className="label">
                            tiktok username or profile link{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <input
                            id={tiktokId}
                            name="tiktokProfile"
                            type="text"
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="@yourname or tiktok.com/@yourname"
                            className={`input ${errors.tiktokProfile ? 'input-error' : ''}`}
                            value={values.tiktokProfile}
                            onChange={(e) =>
                              update({ tiktokProfile: e.target.value }, 'tiktokProfile')
                            }
                            aria-required="true"
                            aria-invalid={Boolean(errors.tiktokProfile)}
                            aria-describedby={
                              errors.tiktokProfile ? tiktokErrorId : tiktokHintId
                            }
                          />
                          {errors.tiktokProfile ? (
                            <span id={tiktokErrorId} className="field-error" role="alert">
                              {errors.tiktokProfile}
                            </span>
                          ) : (
                            <span id={tiktokHintId} className="field-hint">
                              the account where you post your tiktok videos.
                            </span>
                          )}
                        </div>
                      )}

                      {values.instagram && (
                        <div className="field">
                          <label htmlFor={instagramId} className="label">
                            instagram username or profile link{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <input
                            id={instagramId}
                            name="instagramProfile"
                            type="text"
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="@yourname or instagram.com/yourname"
                            className={`input ${errors.instagramProfile ? 'input-error' : ''}`}
                            value={values.instagramProfile}
                            onChange={(e) =>
                              update({ instagramProfile: e.target.value }, 'instagramProfile')
                            }
                            aria-required="true"
                            aria-invalid={Boolean(errors.instagramProfile)}
                            aria-describedby={
                              errors.instagramProfile ? instagramErrorId : instagramHintId
                            }
                          />
                          {errors.instagramProfile ? (
                            <span id={instagramErrorId} className="field-error" role="alert">
                              {errors.instagramProfile}
                            </span>
                          ) : (
                            <span id={instagramHintId} className="field-hint">
                              the account where you post your reels and posts.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor={exampleId} className="label">
                      link to a post you're proud of
                      <span className="forms-optional-tag">(optional)</span>
                    </label>
                    <input
                      id={exampleId}
                      name="example"
                      type="text"
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="tiktok.com/@you/video/..."
                      className={`input ${errors.example ? 'input-error' : ''}`}
                      value={values.example}
                      onChange={(e) => update({ example: e.target.value }, 'example')}
                      aria-invalid={Boolean(errors.example)}
                      aria-describedby={errors.example ? exampleErrorId : exampleHintId}
                    />
                    {errors.example ? (
                      <span id={exampleErrorId} className="field-error" role="alert">
                        {errors.example}
                      </span>
                    ) : (
                      <span id={exampleHintId} className="field-hint">
                        a video, reel or edit that shows what you can do.
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <div className="forms-label-row">
                      <label htmlFor={aboutId} className="label">
                        what do you post, and what would you make for yopi?{' '}
                        <span className="forms-required-mark" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <span className="media-about-count mono" aria-hidden="true">
                        {values.about.length} / {ABOUT_MAX_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id={aboutId}
                      name="about"
                      rows={5}
                      maxLength={ABOUT_MAX_LENGTH}
                      placeholder="e.g. i make minecraft edits and funny clips. for yopi i'd post event recaps and meme edits..."
                      className={`textarea media-about-input ${errors.about ? 'input-error' : ''}`}
                      value={values.about}
                      onChange={(e) => update({ about: e.target.value }, 'about')}
                      aria-required="true"
                      aria-invalid={Boolean(errors.about)}
                      aria-describedby={errors.about ? aboutErrorId : aboutHintId}
                    />
                    {errors.about ? (
                      <span id={aboutErrorId} className="field-error" role="alert">
                        {errors.about}
                      </span>
                    ) : (
                      <span id={aboutHintId} className="field-hint">
                        a few lines is enough. mention if you can edit video or make graphics.
                      </span>
                    )}
                  </div>

                  <div className="forms-footer">
                    <span className="forms-footer-note">
                      <Clock size={14} aria-hidden="true" />
                      {cooldown.isCoolingDown
                        ? `wait ${cooldown.secondsLeft}s before sending again.`
                        : 'sent privately to the media team.'}
                    </span>

                    <div className="forms-actions">
                      <button
                        type="submit"
                        className="btn btn-brown"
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
                            <span>send media application</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>

          <aside className="forms-sidebar" aria-label="media team info">
            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Clapperboard size={17} className="media-side-icon" aria-hidden="true" />
                <span>the media team</span>
              </h3>
              <ul className="forms-checklist">
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>makes videos and posts about yopi for tiktok and instagram.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>shares clips, edits, memes and moments from the server.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>works with staff on ideas and what goes up.</span>
                </li>
              </ul>
            </div>

            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Sparkles size={17} className="media-side-icon" aria-hidden="true" />
                <span>how it works</span>
              </h3>
              <ul className="forms-checklist">
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>pick tiktok, instagram, or both, and add your username or profile link.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>tell us what you post and what you would make for yopi.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>applications go privately to staff.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>staff will follow up with you on discord.</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
