import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  HelpCircle,
  Loader2,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { siteConfig, type WebhookFormat } from '../config/siteConfig';
import {
  INITIAL_APPEAL_VALUES,
  INITIAL_MOD_VALUES,
  type AppealFormValues,
  type FieldErrors,
  type FormTab,
  type ModFormValues,
  type SubmissionSnapshot,
} from '../forms/types';
import { validateAppealForm, validateModForm } from '../forms/validation';
import { describeErrorResponse, resolveDiscordUsername } from '../forms/endpoint';
import { isDiscordId, normalizeDiscordHandle } from '../forms/handle';
import { buildPayloads } from '../forms/payloads';
import { copyText } from '../utils/clipboard';
import '../styles/forms.css';

const COOLDOWN_SECONDS = 5;

const LOOKUP_FEEDBACK = {
  not_found: {
    field: 'we could not find that username in the discord server. use your discord id (17–20 digits).',
    message:
      'we could not find that username in the yopi discord server. paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
  unavailable: {
    field: 'username lookup is unavailable right now. use your discord id (17–20 digits).',
    message:
      'could not check that username right now. paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
  invalid: {
    field: 'enter a valid username, or username#1234 for a legacy account.',
    message:
      'that username does not look valid. check it, or paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
} as const;

export function FormsPortal() {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<FormTab>('mod');
  const [modValues, setModValues] = useState<ModFormValues>(INITIAL_MOD_VALUES);
  const [appealValues, setAppealValues] = useState<AppealFormValues>(INITIAL_APPEAL_VALUES);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showIdHelper, setShowIdHelper] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; corsHint: boolean } | null>(
    null
  );
  const [submission, setSubmission] = useState<SubmissionSnapshot | null>(null);

  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [previewFormat, setPreviewFormat] = useState<WebhookFormat>(siteConfig.webhooks.format);
  const [copiedJson, setCopiedJson] = useState(false);

  const [cooldownLeft, setCooldownLeft] = useState(0);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const serverName = siteConfig.server.name.toLowerCase();
  const activeEndpointUrl = (
    activeTab === 'mod'
      ? siteConfig.webhooks.modApplicationUrl
      : siteConfig.webhooks.banAppealUrl
  ).trim();
  const isEndpointConfigured = activeEndpointUrl.length > 0;

  const previewJsonString = useMemo(() => {
    if (!submission) return '';
    const payload =
      previewFormat === 'discord-webhook'
        ? submission.discordWebhookPayload
        : submission.customBotPayload;
    return JSON.stringify(payload, null, 2);
  }, [submission, previewFormat]);

  const handleTabChange = (nextTab: FormTab) => {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    setErrors({});
    setSubmitError(null);
    setSubmission(null);
    setShowJsonPreview(false);
    setShowIdHelper(false);
    setCopiedJson(false);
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
    if (isSubmitting || cooldownLeft > 0) return;

    setSubmitError(null);

    const validationErrors =
      activeTab === 'mod' ? validateModForm(modValues) : validateAppealForm(appealValues);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    const submittedAt = new Date().toISOString();
    const rawHandle =
      activeTab === 'mod' ? modValues.discordUsername : appealValues.discordUsername;
    const cleanHandle = normalizeDiscordHandle(rawHandle);
    let resolvedUserId = '';

    if (
      isEndpointConfigured &&
      siteConfig.webhooks.format === 'custom-bot' &&
      !isDiscordId(cleanHandle)
    ) {
      setIsSubmitting(true);
      const lookup = await resolveDiscordUsername(cleanHandle);
      if (!lookup.ok) {
        setIsSubmitting(false);
        const feedback = LOOKUP_FEEDBACK[lookup.reason];
        setErrors({ discordUsername: feedback.field });
        setShowIdHelper(true);
        setSubmitError({ message: feedback.message, corsHint: false });
        return;
      }
      resolvedUserId = lookup.id;
    }

    const { customBotPayload, discordWebhookPayload } = buildPayloads(
      activeTab,
      modValues,
      appealValues,
      submittedAt,
      resolvedUserId
    );

    if (!isEndpointConfigured) {
      setPreviewFormat(siteConfig.webhooks.format);
      setSubmission({
        tab: activeTab,
        mode: 'preview',
        submittedAt,
        customBotPayload,
        discordWebhookPayload,
      });
      setShowJsonPreview(true);
      setCooldownLeft(COOLDOWN_SECONDS);
      return;
    }

    setIsSubmitting(true);
    try {
      const payloadToSend =
        siteConfig.webhooks.format === 'discord-webhook'
          ? discordWebhookPayload
          : customBotPayload;

      const response = await fetch(activeEndpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadToSend),
      });

      if (!response.ok) {
        let raw = '';
        try {
          raw = (await response.text()).trim();
        } catch {
          // ignore body parse issues
        }

        const info = describeErrorResponse(response.status, raw);
        if (info.idRejected) {
          setErrors({ discordUsername: 'use your discord id (17–20 digits).' });
          setShowIdHelper(true);
        }
        setSubmitError({ message: info.message, corsHint: false });
        return;
      }

      setPreviewFormat(siteConfig.webhooks.format);
      setSubmission({
        tab: activeTab,
        mode: 'live',
        submittedAt,
        customBotPayload,
        discordWebhookPayload,
      });
      setShowJsonPreview(false);
      setCooldownLeft(COOLDOWN_SECONDS);

      if (activeTab === 'mod') {
        setModValues(INITIAL_MOD_VALUES);
      } else {
        setAppealValues(INITIAL_APPEAL_VALUES);
      }
    } catch (err) {
      const isNetworkOrCors = err instanceof TypeError;
      setSubmitError({
        message: isNetworkOrCors
          ? 'could not reach the configured endpoint.'
          : err instanceof Error
            ? err.message.toLowerCase()
            : 'something went wrong while submitting.',
        corsHint: isNetworkOrCors,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyPayload = async () => {
    if (!previewJsonString) return;
    const ok = await copyText(previewJsonString);
    if (ok) {
      setCopiedJson(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedJson(false);
      }, 2200);
    }
  };

  const handleResetSubmission = () => {
    setSubmission(null);
    setSubmitError(null);
    setShowJsonPreview(false);
    setCopiedJson(false);
  };

  const tabIdMod = `${baseId}-tab-mod`;
  const tabIdAppeal = `${baseId}-tab-appeal`;
  const panelIdMod = `${baseId}-panel-mod`;
  const panelIdAppeal = `${baseId}-panel-appeal`;
  const idHelperPanelId = `${baseId}-userid-helper`;

  return (
    <section id="apply" className="section" aria-labelledby={`${baseId}-heading`}>
      <div className="container">
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h2 id={`${baseId}-heading`} className="section-title">
              apply
            </h2>
            <p className="section-subtitle">mod applications and ban appeals.</p>
          </div>

          <span className={`pill ${isEndpointConfigured ? 'pill-yellow' : 'pill-fish'}`}>
            <span
              className={`status-dot ${isEndpointConfigured ? 'status-dot-live' : 'status-dot-warm'}`}
              aria-hidden="true"
            />
            {isEndpointConfigured ? 'open' : 'preview mode'}
          </span>
        </div>

        <div className="forms-layout">
          {/* main form card */}
          <div className="card forms-main-card">
            <div className="forms-tabs" role="tablist" aria-label="forms">
              <button
                id={tabIdMod}
                type="button"
                role="tab"
                aria-selected={activeTab === 'mod'}
                aria-controls={panelIdMod}
                className={`forms-tab ${activeTab === 'mod' ? 'forms-tab-active' : ''}`}
                onClick={() => handleTabChange('mod')}
              >
                <ShieldCheck size={17} className="forms-tab-icon-mod" aria-hidden="true" />
                <span>mod application</span>
              </button>

              <button
                id={tabIdAppeal}
                type="button"
                role="tab"
                aria-selected={activeTab === 'appeal'}
                aria-controls={panelIdAppeal}
                className={`forms-tab ${activeTab === 'appeal' ? 'forms-tab-active' : ''}`}
                onClick={() => handleTabChange('appeal')}
              >
                <Scale size={17} className="forms-tab-icon-appeal" aria-hidden="true" />
                <span>ban appeal</span>
              </button>
            </div>

            <div
              id={activeTab === 'mod' ? panelIdMod : panelIdAppeal}
              role="tabpanel"
              aria-labelledby={activeTab === 'mod' ? tabIdMod : tabIdAppeal}
            >
              {submitError && (
                <div className="forms-alert-error" role="alert">
                  <AlertCircle size={18} className="forms-alert-error-icon" aria-hidden="true" />
                  <div>
                    <div className="forms-alert-title">could not send submission</div>
                    <div>{submitError.message}</div>
                    {submitError.corsHint && (
                      <div className="forms-alert-cors">
                        tip: check that your endpoint is online and allows cors{' '}
                        <code className="mono">post</code> requests with{' '}
                        <code className="mono">content-type: application/json</code>.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {submission ? (
                <div className="forms-result-card" role="status" aria-live="polite">
                  <div className="forms-result-head">
                    <span
                      className={`forms-result-icon ${
                        submission.mode === 'live'
                          ? 'forms-result-icon-live'
                          : 'forms-result-icon-preview'
                      }`}
                      aria-hidden="true"
                    >
                      {submission.mode === 'live' ? (
                        <CheckCircle2 size={22} />
                      ) : (
                        <Bot size={22} />
                      )}
                    </span>
                    <div>
                      <h3 className="forms-result-title">
                        {submission.mode === 'live'
                          ? submission.tab === 'mod'
                            ? 'mod application sent.'
                            : 'ban appeal sent.'
                          : 'validated & ready for your bot.'}
                      </h3>
                      <p className="forms-result-desc">
                        {submission.mode === 'live' ? (
                          <>
                            received at{' '}
                            <span className="mono">
                              {new Date(submission.submittedAt)
                                .toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                                .toLowerCase()}
                            </span>
                            . staff will follow up in discord.
                          </>
                        ) : (
                          <>
                            all fields look good. connect your bot or webhook url to send live, or
                            copy the json below to test your endpoint.
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="forms-result-controls">
                    {submission.mode === 'preview' ? (
                      <div className="forms-result-left-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setShowJsonPreview((v) => !v)}
                          aria-expanded={showJsonPreview}
                        >
                          <Code2 size={15} aria-hidden="true" />
                          <span>{showJsonPreview ? 'hide json' : 'show json'}</span>
                          {showJsonPreview ? (
                            <ChevronUp size={14} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={14} aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleCopyPayload}
                        >
                          {copiedJson ? (
                            <>
                              <Check size={15} aria-hidden="true" />
                              <span>copied json</span>
                            </>
                          ) : (
                            <>
                              <Copy size={15} aria-hidden="true" />
                              <span>copy json payload</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      <div />
                    )}

                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleResetSubmission}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>{submission.mode === 'live' ? 'submit another' : 'back to form'}</span>
                    </button>
                  </div>

                  {showJsonPreview && (
                    <div className="forms-json-wrap">
                      <div className="forms-json-bar">
                        <span>
                          {previewFormat === 'custom-bot'
                            ? 'custom bot json'
                            : 'discord webhook embed'}
                        </span>
                        <div className="forms-format-toggle" role="group" aria-label="payload format">
                          <button
                            type="button"
                            className={`forms-format-btn ${
                              previewFormat === 'custom-bot' ? 'forms-format-btn-active' : ''
                            }`}
                            onClick={() => setPreviewFormat('custom-bot')}
                          >
                            custom-bot
                          </button>
                          <button
                            type="button"
                            className={`forms-format-btn ${
                              previewFormat === 'discord-webhook' ? 'forms-format-btn-active' : ''
                            }`}
                            onClick={() => setPreviewFormat('discord-webhook')}
                          >
                            discord-webhook
                          </button>
                        </div>
                      </div>
                      <pre className="forms-json-pre">
                        <code>{previewJsonString}</code>
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <form className="forms-fields" onSubmit={handleSubmit} noValidate>
                                    {/* shared identity row */}
                  <div className="field">
                    <div className="forms-label-row">
                      <label htmlFor={`${baseId}-${activeTab}-handle`} className="label">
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
                      id={`${baseId}-${activeTab}-handle`}
                      name="discordHandle"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="username or 17–20 digit id"
                      className={`input ${errors.discordUsername ? 'input-error' : ''}`}
                      value={
                        activeTab === 'mod'
                          ? modValues.discordUsername
                          : appealValues.discordUsername
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        clearFieldError('discordUsername');
                        if (activeTab === 'mod') {
                          setModValues((prev) => ({ ...prev, discordUsername: val }));
                        } else {
                          setAppealValues((prev) => ({ ...prev, discordUsername: val }));
                        }
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(errors.discordUsername)}
                      aria-describedby={
                        errors.discordUsername
                          ? `${baseId}-${activeTab}-handle-err`
                          : `${baseId}-${activeTab}-handle-hint`
                      }
                    />
                    {errors.discordUsername ? (
                      <span
                        id={`${baseId}-${activeTab}-handle-err`}
                        className="field-error"
                        role="alert"
                      >
                        {errors.discordUsername}
                      </span>
                    ) : (
                      <span id={`${baseId}-${activeTab}-handle-hint`} className="field-hint">
                        a username works for yopi discord members. an id always works.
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

{activeTab === 'mod' ? (
                    <>
                      <div className="forms-grid-2">
                        <div className="field">
                          <label htmlFor={`${baseId}-mod-age-tz`} className="label">
                            age range / timezone{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <input
                            id={`${baseId}-mod-age-tz`}
                            name="ageTimezone"
                            type="text"
                            placeholder="e.g. 18–21 · est (utc-5)"
                            className={`input ${errors.ageTimezone ? 'input-error' : ''}`}
                            value={modValues.ageTimezone}
                            onChange={(e) => {
                              clearFieldError('ageTimezone');
                              setModValues((prev) => ({ ...prev, ageTimezone: e.target.value }));
                            }}
                            aria-required="true"
                            aria-invalid={Boolean(errors.ageTimezone)}
                            aria-describedby={
                              errors.ageTimezone ? `${baseId}-mod-age-tz-err` : undefined
                            }
                          />
                          {errors.ageTimezone && (
                            <span
                              id={`${baseId}-mod-age-tz-err`}
                              className="field-error"
                              role="alert"
                            >
                              {errors.ageTimezone}
                            </span>
                          )}
                        </div>

                        <div className="field">
                          <label htmlFor={`${baseId}-mod-availability`} className="label">
                            weekly availability
                            <span className="forms-optional-tag">(hours / days)</span>
                          </label>
                          <input
                            id={`${baseId}-mod-availability`}
                            name="weeklyAvailability"
                            type="text"
                            placeholder="e.g. 8–10 hrs/wk · evenings"
                            className="input"
                            value={modValues.weeklyAvailability}
                            onChange={(e) =>
                              setModValues((prev) => ({
                                ...prev,
                                weeklyAvailability: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label htmlFor={`${baseId}-mod-experience`} className="label">
                          prior moderation experience
                          <span className="forms-optional-tag">(optional)</span>
                        </label>
                        <textarea
                          id={`${baseId}-mod-experience`}
                          name="priorExperience"
                          rows={3}
                          placeholder="any servers or communities you've moderated before (or leave blank)."
                          className="textarea"
                          value={modValues.priorExperience}
                          onChange={(e) =>
                            setModValues((prev) => ({ ...prev, priorExperience: e.target.value }))
                          }
                        />
                      </div>

                      <div className="field">
                        <label htmlFor={`${baseId}-mod-scenario`} className="label">
                          two members start arguing in general chat during a giveaway — how do you
                          handle it?{' '}
                          <span className="forms-required-mark" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <textarea
                          id={`${baseId}-mod-scenario`}
                          name="scenarioAnswer"
                          rows={4}
                          placeholder="describe how you'd handle the situation..."
                          className={`textarea ${errors.scenarioAnswer ? 'input-error' : ''}`}
                          value={modValues.scenarioAnswer}
                          onChange={(e) => {
                            clearFieldError('scenarioAnswer');
                            setModValues((prev) => ({ ...prev, scenarioAnswer: e.target.value }));
                          }}
                          aria-required="true"
                          aria-invalid={Boolean(errors.scenarioAnswer)}
                          aria-describedby={
                            errors.scenarioAnswer ? `${baseId}-mod-scenario-err` : undefined
                          }
                        />
                        {errors.scenarioAnswer && (
                          <span
                            id={`${baseId}-mod-scenario-err`}
                            className="field-error"
                            role="alert"
                          >
                            {errors.scenarioAnswer}
                          </span>
                        )}
                      </div>

                      <div className="field">
                        <label htmlFor={`${baseId}-mod-motivation`} className="label">
                          why do you want to help moderate {serverName}?{' '}
                          <span className="forms-required-mark" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <textarea
                          id={`${baseId}-mod-motivation`}
                          name="motivation"
                          rows={3}
                          placeholder="short answer is fine..."
                          className={`textarea ${errors.motivation ? 'input-error' : ''}`}
                          value={modValues.motivation}
                          onChange={(e) => {
                            clearFieldError('motivation');
                            setModValues((prev) => ({ ...prev, motivation: e.target.value }));
                          }}
                          aria-required="true"
                          aria-invalid={Boolean(errors.motivation)}
                          aria-describedby={
                            errors.motivation ? `${baseId}-mod-motivation-err` : undefined
                          }
                        />
                        {errors.motivation && (
                          <span
                            id={`${baseId}-mod-motivation-err`}
                            className="field-error"
                            role="alert"
                          >
                            {errors.motivation}
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="forms-grid-2">
                        <div className="field">
                          <label htmlFor={`${baseId}-appeal-date`} className="label">
                            approximate date of ban{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <input
                            id={`${baseId}-appeal-date`}
                            name="banDate"
                            type="text"
                            placeholder="e.g. march 2026"
                            className={`input ${errors.banDate ? 'input-error' : ''}`}
                            value={appealValues.banDate}
                            onChange={(e) => {
                              clearFieldError('banDate');
                              setAppealValues((prev) => ({ ...prev, banDate: e.target.value }));
                            }}
                            aria-required="true"
                            aria-invalid={Boolean(errors.banDate)}
                            aria-describedby={
                              errors.banDate ? `${baseId}-appeal-date-err` : undefined
                            }
                          />
                          {errors.banDate && (
                            <span
                              id={`${baseId}-appeal-date-err`}
                              className="field-error"
                              role="alert"
                            >
                              {errors.banDate}
                            </span>
                          )}
                        </div>

                        <div className="field">
                          <label htmlFor={`${baseId}-appeal-reason`} className="label">
                            stated ban reason{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <input
                            id={`${baseId}-appeal-reason`}
                            name="banReason"
                            type="text"
                            placeholder="reason shown (or unknown)"
                            className={`input ${errors.banReason ? 'input-error' : ''}`}
                            value={appealValues.banReason}
                            onChange={(e) => {
                              clearFieldError('banReason');
                              setAppealValues((prev) => ({ ...prev, banReason: e.target.value }));
                            }}
                            aria-required="true"
                            aria-invalid={Boolean(errors.banReason)}
                            aria-describedby={
                              errors.banReason ? `${baseId}-appeal-reason-err` : undefined
                            }
                          />
                          {errors.banReason && (
                            <span
                              id={`${baseId}-appeal-reason-err`}
                              className="field-error"
                              role="alert"
                            >
                              {errors.banReason}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="field">
                        <label htmlFor={`${baseId}-appeal-explanation`} className="label">
                          your appeal / why should we reconsider?{' '}
                          <span className="forms-required-mark" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <textarea
                          id={`${baseId}-appeal-explanation`}
                          name="appealExplanation"
                          rows={4}
                          placeholder="explain what happened..."
                          className={`textarea ${errors.appealExplanation ? 'input-error' : ''}`}
                          value={appealValues.appealExplanation}
                          onChange={(e) => {
                            clearFieldError('appealExplanation');
                            setAppealValues((prev) => ({
                              ...prev,
                              appealExplanation: e.target.value,
                            }));
                          }}
                          aria-required="true"
                          aria-invalid={Boolean(errors.appealExplanation)}
                          aria-describedby={
                            errors.appealExplanation
                              ? `${baseId}-appeal-explanation-err`
                              : undefined
                          }
                        />
                        {errors.appealExplanation && (
                          <span
                            id={`${baseId}-appeal-explanation-err`}
                            className="field-error"
                            role="alert"
                          >
                            {errors.appealExplanation}
                          </span>
                        )}
                      </div>

                      <label htmlFor={`${baseId}-appeal-rules`} className="forms-checkbox-row">
                        <input
                          id={`${baseId}-appeal-rules`}
                          type="checkbox"
                          className="forms-checkbox-input"
                          checked={appealValues.agreedToRules}
                          onChange={(e) =>
                            setAppealValues((prev) => ({
                              ...prev,
                              agreedToRules: e.target.checked,
                            }))
                          }
                        />
                        <span className="forms-checkbox-text">
                          i have read the{' '}
                          <Link to="/rules" style={{ textDecoration: 'underline' }}>
                            server rules
                          </Link>{' '}
                          and agree to follow them if unbanned.{' '}
                          <span className="forms-optional-tag">(optional)</span>
                        </span>
                      </label>
                    </>
                  )}

                  <div className="forms-footer">
                    <span className="forms-footer-note">
                      <Clock size={14} aria-hidden="true" />
                      {cooldownLeft > 0
                        ? `wait ${cooldownLeft}s before submitting again.`
                        : isEndpointConfigured
                          ? 'sent privately to staff.'
                          : 'validates & shows copyable bot json.'}
                    </span>

                    <div className="forms-actions">
                      <button
                        type="submit"
                        className={`btn ${activeTab === 'mod' ? 'btn-primary' : 'btn-brown'}`}
                        disabled={isSubmitting || cooldownLeft > 0}
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 size={16} className="forms-spinner" aria-hidden="true" />
                            <span>sending…</span>
                          </>
                        ) : cooldownLeft > 0 ? (
                          <span>wait {cooldownLeft}s</span>
                        ) : (
                          <>
                            <Send size={15} aria-hidden="true" />
                            <span>
                              {activeTab === 'mod'
                                ? 'submit mod application'
                                : 'submit ban appeal'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* concise factual sidebar */}
          <aside className="forms-sidebar" aria-label="form info">
            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Bot size={17} style={{ color: 'var(--accent-fish)' }} aria-hidden="true" />
                <span>how it works</span>
              </h3>
              <ul className="forms-checklist">
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>submissions go directly to a private mod-only channel.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>a username works for yopi discord members. an id always works.</span>
                </li>
                <li>
                  <span className="forms-checklist-dot" aria-hidden="true" />
                  <span>staff will follow up with you on discord.</span>
                </li>
              </ul>

              <div className="forms-bot-meta">
                <div>
                  status:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {isEndpointConfigured ? 'open' : 'preview mode'}
                  </strong>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
