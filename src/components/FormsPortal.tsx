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
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { siteConfig, type WebhookFormat } from '../config/siteConfig';
import {
  FIELD_LIMITS,
  INITIAL_APPEAL_VALUES,
  INITIAL_MOD_VALUES,
  type AppealFormValues,
  type FieldErrors,
  type FormMode,
  type ModFormValues,
  type SubmissionSnapshot,
} from '../forms/types';
import { validateAppealForm, validateHandle, validateModForm } from '../forms/validation';
import {
  checkApplicationStatus,
  describeErrorResponse,
  extractTrackingCode,
  isTimeoutError,
  normalizeTrackingCode,
  postJsonWithTimeout,
  resolveDiscordUsername,
  TRACKING_CODE_RE,
  type ApplicationStatusResult,
  type ApplicationStatusValue,
} from '../forms/endpoint';
import { HANDLE_FEEDBACK, isDiscordId, normalizeDiscordHandle } from '../forms/handle';
import { buildPayloads } from '../forms/payloads';
import { useCooldown } from '../hooks/useCooldown';
import { copyText } from '../utils/clipboard';
import '../styles/forms.css';

const COOLDOWN_SECONDS = 5;
const DRAFT_KEYS: Record<FormMode, string> = {
  mod: 'yopi-draft-mod',
  appeal: 'yopi-draft-appeal',
};
const TRACKING_KEYS: Record<FormMode, string> = {
  mod: 'yopi-tracking-mod',
  appeal: 'yopi-tracking-appeal',
};

const STATUS_META: Record<
  ApplicationStatusValue,
  { pillClass: string; label: string; message: string; liveDot?: boolean }
> = {
  pending: {
    pillClass: 'pill-neutral',
    label: 'pending',
    message: 'waiting for staff review.',
  },
  under_review: {
    pillClass: 'pill-fish',
    label: 'under review',
    message: 'staff are reviewing your submission.',
  },
  accepted: {
    pillClass: 'pill-yellow',
    label: 'accepted',
    message: 'accepted.',
    liveDot: true,
  },
  rejected: {
    pillClass: 'pill-brown',
    label: 'not accepted',
    message: 'not accepted.',
  },
};

const STATUS_ERROR_MESSAGES: Record<
  Extract<ApplicationStatusResult, { ok: false }>['reason'],
  string
> = {
  invalid_code: 'enter a valid tracking code (like yopi-m-… or yopi-a-…).',
  not_found: 'no submission found for that code (codes expire after 90 days).',
  rate_limited: 'too many checks. wait a minute and try again.',
  unavailable: 'status check is not available right now.',
};

type HandleCheckState =
  | { status: 'idle' }
  | { status: 'checking'; raw: string }
  | { status: 'verified'; raw: string; id: string; username: string };

interface SummaryEntry {
  label: string;
  value: string;
}

const PAGE_COPY: Record<
  FormMode,
  {
    id: string;
    heading: string;
    subtitle: string;
    otherPath: string;
    otherLabel: string;
    closedHeading: string;
    handleHint: string;
  }
> = {
  mod: {
    id: 'apply',
    heading: 'mod application',
    subtitle: 'apply to join the yopi mod team.',
    otherPath: '/appeals',
    otherLabel: 'banned? submit a ban appeal',
    closedHeading: 'mod applications are closed.',
    handleHint: 'a username works for yopi discord members. an id always works.',
  },
  appeal: {
    id: 'appeals',
    heading: 'ban appeal',
    subtitle: 'appeal a ban from the yopi discord.',
    otherPath: '/apply',
    otherLabel: 'want to join the team? apply for mod',
    closedHeading: 'ban appeals are paused.',
    handleHint: 'banned users: paste your 17–20 digit discord id (or try your exact username).',
  },
};

function loadDraft<T extends object>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;

    const record = parsed as Record<string, unknown>;
    const next = { ...fallback } as Record<string, unknown>;
    for (const [k, defaultVal] of Object.entries(fallback)) {
      if (typeof record[k] === typeof defaultVal) {
        next[k] = record[k];
      }
    }
    return next as T;
  } catch {
    return fallback;
  }
}

function isModDraftEmpty(values: ModFormValues): boolean {
  return (
    !values.discordUsername.trim() &&
    !values.ageTimezone.trim() &&
    !values.weeklyAvailability.trim() &&
    !values.priorExperience.trim() &&
    !values.scenarioAnswer.trim() &&
    !values.motivation.trim()
  );
}

function isAppealDraftEmpty(values: AppealFormValues): boolean {
  return (
    !values.discordUsername.trim() &&
    !values.banDate.trim() &&
    !values.banReason.trim() &&
    !values.appealExplanation.trim() &&
    !values.agreedToRules
  );
}

function persistDraft(key: string, empty: boolean, value: object): void {
  try {
    if (empty) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function clearDraftStorage(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function loadSavedTrackingCode(mode: FormMode): string {
  try {
    const raw = window.localStorage.getItem(TRACKING_KEYS[mode]);
    if (!raw) return '';
    const normalized = normalizeTrackingCode(raw);
    return TRACKING_CODE_RE.test(normalized) ? normalized : '';
  } catch {
    return '';
  }
}

function saveTrackingCode(mode: FormMode, code: string): void {
  try {
    const normalized = normalizeTrackingCode(code);
    if (TRACKING_CODE_RE.test(normalized)) {
      window.localStorage.setItem(TRACKING_KEYS[mode], normalized);
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function clearSavedTrackingCode(mode: FormMode): void {
  try {
    window.localStorage.removeItem(TRACKING_KEYS[mode]);
  } catch {
    // ignore storage errors
  }
}

function formatStatusTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.toLowerCase();
  return date
    .toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    .toLowerCase();
}

function buildSummaryEntries(
  mode: FormMode,
  modValues: ModFormValues,
  appealValues: AppealFormValues
): SummaryEntry[] {
  if (mode === 'mod') {
    return [
      { label: 'discord username or id', value: normalizeDiscordHandle(modValues.discordUsername) },
      { label: 'age range / timezone', value: modValues.ageTimezone.trim() },
      {
        label: 'weekly availability',
        value: modValues.weeklyAvailability.trim() || 'not specified',
      },
      {
        label: 'prior moderation experience',
        value: modValues.priorExperience.trim() || 'none specified',
      },
      {
        label: 'scenario: argument during a giveaway',
        value: modValues.scenarioAnswer.trim(),
      },
      {
        label: `why moderate ${siteConfig.server.name.toLowerCase()}?`,
        value: modValues.motivation.trim(),
      },
    ];
  }

  return [
    { label: 'discord username or id', value: normalizeDiscordHandle(appealValues.discordUsername) },
    { label: 'approximate date of ban', value: appealValues.banDate.trim() },
    { label: 'stated ban reason', value: appealValues.banReason.trim() },
    { label: 'appeal explanation', value: appealValues.appealExplanation.trim() },
    {
      label: 'confirmed server rules',
      value: appealValues.agreedToRules ? 'yes' : 'no',
    },
  ];
}

function detectLocalTimezone(): string | null {
  try {
    const iana = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(
      new Date()
    );
    const shortName = parts.find((p) => p.type === 'timeZoneName')?.value?.trim();
    if (shortName && iana) {
      const lowerShort = shortName.toLowerCase().replace(/^gmt/, 'utc');
      const lowerIana = iana.toLowerCase();
      return lowerIana.includes(lowerShort) ? lowerIana : `${lowerShort} (${lowerIana})`;
    }
    return (shortName || iana || '').toLowerCase().replace(/^gmt/, 'utc') || null;
  } catch {
    return null;
  }
}

function CharCounter({
  value,
  max,
  min,
}: {
  value: string;
  max: number;
  min?: number;
}) {
  const trimmedLen = value.trim().length;
  const needsMore = typeof min === 'number' && trimmedLen < min;
  const nearMax = !needsMore && value.length >= Math.floor(max * 0.9);
  const className = [
    'forms-char-count',
    'mono',
    needsMore && trimmedLen > 0 ? 'forms-char-count-warn' : '',
    nearMax ? 'forms-char-count-near' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={className} aria-hidden="true">
      {needsMore ? `${trimmedLen} / ${min} min` : `${value.length} / ${max}`}
    </span>
  );
}

export function FormsPortal({ mode }: { mode: FormMode }) {
  const baseId = useId();
  const [modValues, setModValues] = useState<ModFormValues>(() =>
    mode === 'mod' ? loadDraft(DRAFT_KEYS.mod, INITIAL_MOD_VALUES) : INITIAL_MOD_VALUES
  );
  const [appealValues, setAppealValues] = useState<AppealFormValues>(() =>
    mode === 'appeal' ? loadDraft(DRAFT_KEYS.appeal, INITIAL_APPEAL_VALUES) : INITIAL_APPEAL_VALUES
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showIdHelper, setShowIdHelper] = useState(false);
  const [handleCheck, setHandleCheck] = useState<HandleCheckState>({ status: 'idle' });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; corsHint: boolean } | null>(
    null
  );
  const [submission, setSubmission] = useState<SubmissionSnapshot | null>(null);
  const [submittedSummary, setSubmittedSummary] = useState<SummaryEntry[]>([]);
  const [showSummary, setShowSummary] = useState(false);

  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [previewFormat, setPreviewFormat] = useState<WebhookFormat>(siteConfig.webhooks.format);
  const [copiedJson, setCopiedJson] = useState(false);

  const [submittedTrackingCode, setSubmittedTrackingCode] = useState<string | null>(null);
  const [copiedTrackingCode, setCopiedTrackingCode] = useState(false);
  const [savedTrackingCode, setSavedTrackingCode] = useState<string>(() =>
    loadSavedTrackingCode(mode)
  );
  const [statusCodeInput, setStatusCodeInput] = useState<string>(() =>
    loadSavedTrackingCode(mode)
  );
  const [statusChecking, setStatusChecking] = useState(false);
  const [statusResult, setStatusResult] = useState<ApplicationStatusResult | null>(null);

  const cooldown = useCooldown();
  const formRef = useRef<HTMLFormElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const trackingCopyTimerRef = useRef<number | null>(null);
  const checkSeqRef = useRef(0);
  const statusCheckSeqRef = useRef(0);
  const prevModeRef = useRef<FormMode>(mode);

  useEffect(() => {
    if (mode !== 'mod') return;
    persistDraft(DRAFT_KEYS.mod, isModDraftEmpty(modValues), modValues);
  }, [mode, modValues]);

  useEffect(() => {
    if (mode !== 'appeal') return;
    persistDraft(DRAFT_KEYS.appeal, isAppealDraftEmpty(appealValues), appealValues);
  }, [mode, appealValues]);

  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    checkSeqRef.current += 1;
    statusCheckSeqRef.current += 1;
    const saved = loadSavedTrackingCode(mode);
    setErrors({});
    setSubmitError(null);
    setSubmission(null);
    setSubmittedSummary([]);
    setShowSummary(false);
    setShowJsonPreview(false);
    setShowIdHelper(false);
    setHandleCheck({ status: 'idle' });
    setCopiedJson(false);
    setSubmittedTrackingCode(null);
    setCopiedTrackingCode(false);
    if (trackingCopyTimerRef.current !== null) {
      window.clearTimeout(trackingCopyTimerRef.current);
      trackingCopyTimerRef.current = null;
    }
    setSavedTrackingCode(saved);
    setStatusCodeInput(saved);
    setStatusChecking(false);
    setStatusResult(null);
  }, [mode]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (trackingCopyTimerRef.current !== null) {
        window.clearTimeout(trackingCopyTimerRef.current);
      }
    };
  }, []);

  const page = PAGE_COPY[mode];
  const serverName = siteConfig.server.name.toLowerCase();
  const applicationStatus = siteConfig.applications[mode];
  const isFormOpen = applicationStatus.open;
  const activeEndpointUrl = (
    mode === 'mod' ? siteConfig.webhooks.modApplicationUrl : siteConfig.webhooks.banAppealUrl
  ).trim();
  const isEndpointConfigured = activeEndpointUrl.length > 0;
  const isCustomBotMode = siteConfig.webhooks.format === 'custom-bot';

  const currentHandleRaw =
    mode === 'mod' ? modValues.discordUsername : appealValues.discordUsername;
  const cleanCurrentHandle = normalizeDiscordHandle(currentHandleRaw);
  const canCheckHandle =
    isEndpointConfigured &&
    isCustomBotMode &&
    cleanCurrentHandle.length > 0 &&
    !isDiscordId(cleanCurrentHandle);
  const isHandleVerified =
    handleCheck.status === 'verified' && handleCheck.raw === cleanCurrentHandle;
  const isCheckingHandle =
    handleCheck.status === 'checking' && handleCheck.raw === cleanCurrentHandle;

  const hasDraft =
    mode === 'mod' ? !isModDraftEmpty(modValues) : !isAppealDraftEmpty(appealValues);

  const previewJsonString = useMemo(() => {
    if (!submission) return '';
    const payload =
      previewFormat === 'discord-webhook'
        ? submission.discordWebhookPayload
        : submission.customBotPayload;
    return JSON.stringify(payload, null, 2);
  }, [submission, previewFormat]);

  const clearFieldError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      firstInvalid?.focus();
      firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleCheckDiscord = async () => {
    if (!canCheckHandle || isCheckingHandle || isSubmitting) return;

    const handleError = validateHandle(currentHandleRaw);
    if (handleError) {
      setErrors((prev) => ({ ...prev, discordUsername: handleError }));
      return;
    }

    clearFieldError('discordUsername');
    setSubmitError(null);
    const seq = ++checkSeqRef.current;
    setHandleCheck({ status: 'checking', raw: cleanCurrentHandle });

    const lookup = await resolveDiscordUsername(cleanCurrentHandle);
    if (checkSeqRef.current !== seq) return;

    if (lookup.ok) {
      setHandleCheck({
        status: 'verified',
        raw: cleanCurrentHandle,
        id: lookup.id,
        username: lookup.username,
      });
      return;
    }

    setHandleCheck({ status: 'idle' });
    const feedback = HANDLE_FEEDBACK[lookup.reason];
    setErrors((prev) => ({ ...prev, discordUsername: feedback.field }));
    setShowIdHelper(true);
  };

  const handleDetectTimezone = () => {
    const detected = detectLocalTimezone();
    if (!detected) return;

    clearFieldError('ageTimezone');
    setModValues((prev) => {
      const existing = prev.ageTimezone.trim();
      if (!existing) return { ...prev, ageTimezone: detected };
      if (existing.toLowerCase().includes(detected)) return prev;
      const combined = `${existing} · ${detected}`;
      if (combined.length > FIELD_LIMITS.ageTimezoneMax) return prev;
      return { ...prev, ageTimezone: combined };
    });
  };

  const handleClearDraft = () => {
    checkSeqRef.current += 1;
    setHandleCheck({ status: 'idle' });
    setErrors({});
    setSubmitError(null);
    clearDraftStorage(DRAFT_KEYS[mode]);
    if (mode === 'mod') {
      setModValues(INITIAL_MOD_VALUES);
    } else {
      setAppealValues(INITIAL_APPEAL_VALUES);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || cooldown.isCoolingDown || !isFormOpen) return;

    setSubmitError(null);

    const validationErrors =
      mode === 'mod' ? validateModForm(modValues) : validateAppealForm(appealValues);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      focusFirstInvalid();
      return;
    }

    checkSeqRef.current += 1;
    if (handleCheck.status === 'checking') {
      setHandleCheck({ status: 'idle' });
    }

    setErrors({});
    const submittedAt = new Date().toISOString();
    const rawHandle =
      mode === 'mod' ? modValues.discordUsername : appealValues.discordUsername;
    const cleanHandle = normalizeDiscordHandle(rawHandle);
    let resolvedUserId = '';

    if (isEndpointConfigured && isCustomBotMode && !isDiscordId(cleanHandle)) {
      if (handleCheck.status === 'verified' && handleCheck.raw === cleanHandle) {
        resolvedUserId = handleCheck.id;
      } else {
        setIsSubmitting(true);
        const lookup = await resolveDiscordUsername(cleanHandle);
        if (!lookup.ok) {
          setIsSubmitting(false);
          const feedback = HANDLE_FEEDBACK[lookup.reason];
          setErrors({ discordUsername: feedback.field });
          setShowIdHelper(true);
          setSubmitError({ message: feedback.message, corsHint: false });
          focusFirstInvalid();
          return;
        }
        resolvedUserId = lookup.id;
      }
    }

    const { customBotPayload, discordWebhookPayload } = buildPayloads(
      mode,
      modValues,
      appealValues,
      submittedAt,
      resolvedUserId
    );

    if (!isEndpointConfigured) {
      setPreviewFormat(siteConfig.webhooks.format);
      setSubmittedSummary([]);
      setShowSummary(false);
      setSubmittedTrackingCode(null);
      setCopiedTrackingCode(false);
      setSubmission({
        form: mode,
        mode: 'preview',
        submittedAt,
        customBotPayload,
        discordWebhookPayload,
      });
      setShowJsonPreview(true);
      cooldown.start(COOLDOWN_SECONDS);
      return;
    }

    setIsSubmitting(true);
    try {
      const payloadToSend =
        siteConfig.webhooks.format === 'discord-webhook'
          ? discordWebhookPayload
          : customBotPayload;

      const response = await postJsonWithTimeout(activeEndpointUrl, payloadToSend);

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
          focusFirstInvalid();
        }
        setSubmitError({ message: info.message, corsHint: false });
        return;
      }

      let replyData: unknown = null;
      try {
        replyData = await response.json();
      } catch {
        // old worker may return empty/text
      }
      const trackingCode = extractTrackingCode(replyData);
      setCopiedTrackingCode(false);
      if (trackingCopyTimerRef.current !== null) {
        window.clearTimeout(trackingCopyTimerRef.current);
        trackingCopyTimerRef.current = null;
      }
      if (trackingCode) {
        saveTrackingCode(mode, trackingCode);
        setSubmittedTrackingCode(trackingCode);
        setSavedTrackingCode(trackingCode);
        setStatusCodeInput(trackingCode);
        setStatusResult(null);
      } else {
        setSubmittedTrackingCode(null);
      }

      const summarySnapshot = buildSummaryEntries(mode, modValues, appealValues);
      setPreviewFormat(siteConfig.webhooks.format);
      setSubmittedSummary(summarySnapshot);
      setShowSummary(false);
      setSubmission({
        form: mode,
        mode: 'live',
        submittedAt,
        customBotPayload,
        discordWebhookPayload,
      });
      setShowJsonPreview(false);
      setHandleCheck({ status: 'idle' });
      cooldown.start(COOLDOWN_SECONDS);
      clearDraftStorage(DRAFT_KEYS[mode]);

      if (mode === 'mod') {
        setModValues(INITIAL_MOD_VALUES);
      } else {
        setAppealValues(INITIAL_APPEAL_VALUES);
      }
    } catch (err) {
      if (isTimeoutError(err)) {
        setSubmitError({
          message: 'request timed out. try again in a moment.',
          corsHint: false,
        });
      } else {
        const isNetworkOrCors = err instanceof TypeError;
        setSubmitError({
          message: isNetworkOrCors
            ? 'could not reach the configured endpoint.'
            : err instanceof Error
              ? err.message.toLowerCase()
              : 'something went wrong while submitting.',
          corsHint: isNetworkOrCors,
        });
      }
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
    setSubmittedSummary([]);
    setShowSummary(false);
    setSubmitError(null);
    setShowJsonPreview(false);
    setCopiedJson(false);
    setSubmittedTrackingCode(null);
    setCopiedTrackingCode(false);
    if (trackingCopyTimerRef.current !== null) {
      window.clearTimeout(trackingCopyTimerRef.current);
      trackingCopyTimerRef.current = null;
    }
  };

  const handleCopyTrackingCode = async () => {
    if (!submittedTrackingCode) return;
    const ok = await copyText(submittedTrackingCode);
    if (ok) {
      setCopiedTrackingCode(true);
      if (trackingCopyTimerRef.current !== null) {
        window.clearTimeout(trackingCopyTimerRef.current);
      }
      trackingCopyTimerRef.current = window.setTimeout(() => {
        setCopiedTrackingCode(false);
      }, 2200);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isEndpointConfigured || !isCustomBotMode || statusChecking) return;

    const seq = ++statusCheckSeqRef.current;
    setStatusChecking(true);
    setStatusResult(null);

    const result = await checkApplicationStatus(activeEndpointUrl, statusCodeInput);
    if (statusCheckSeqRef.current !== seq) return;

    setStatusResult(result);
    setStatusChecking(false);
  };

  const handleForgetTrackingCode = () => {
    statusCheckSeqRef.current += 1;
    clearSavedTrackingCode(mode);
    setSavedTrackingCode('');
    setStatusCodeInput('');
    setStatusChecking(false);
    setStatusResult(null);
  };

  const idHelperPanelId = `${baseId}-userid-helper`;
  const pillClass = !isFormOpen
    ? 'pill-neutral'
    : isEndpointConfigured
      ? 'pill-yellow'
      : 'pill-fish';
  const statusLabel = !isFormOpen ? 'closed' : isEndpointConfigured ? 'open' : 'preview mode';

  return (
    <section id={page.id} className="section" aria-labelledby={`${baseId}-heading`}>
      <div className="container">
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h2 id={`${baseId}-heading`} className="section-title">
              {page.heading}
            </h2>
            <p className="section-subtitle">{page.subtitle}</p>
            <Link to={page.otherPath} className="forms-cross-link">
              {page.otherLabel}
            </Link>
          </div>

          <span className={`pill ${pillClass}`}>
            <span
              className={`status-dot ${
                isFormOpen && isEndpointConfigured ? 'status-dot-live' : 'status-dot-warm'
              }`}
              aria-hidden="true"
            />
            {statusLabel}
          </span>
        </div>

        <div className="forms-layout">
          {/* main form card */}
          <div className="card forms-main-card">
            <div>
              {submitError && isFormOpen && (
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

              {!isFormOpen ? (
                <div className="forms-result-card" role="status">
                  <div className="forms-result-head">
                    <span
                      className="forms-result-icon forms-result-icon-closed"
                      aria-hidden="true"
                    >
                      <Lock size={22} />
                    </span>
                    <div>
                      <h3 className="forms-result-title">{page.closedHeading}</h3>
                      <p className="forms-result-desc">{applicationStatus.closedMessage}</p>
                    </div>
                  </div>
                </div>
              ) : submission ? (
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
                          ? submission.form === 'mod'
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

                  {submission.mode === 'live' && submittedTrackingCode && (
                    <div className="forms-tracking-box">
                      <span className="forms-tracking-label">tracking code</span>
                      <div className="forms-tracking-row">
                        <code className="forms-tracking-code mono">{submittedTrackingCode}</code>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleCopyTrackingCode}
                        >
                          {copiedTrackingCode ? (
                            <>
                              <Check size={14} aria-hidden="true" />
                              <span>copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} aria-hidden="true" />
                              <span>copy code</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="forms-tracking-hint">
                        save this code to check your status here anytime.
                      </p>
                    </div>
                  )}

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
                    ) : submittedSummary.length > 0 ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setShowSummary((v) => !v)}
                        aria-expanded={showSummary}
                      >
                        <FileText size={15} aria-hidden="true" />
                        <span>{showSummary ? 'hide your submission' : 'view your submission'}</span>
                        {showSummary ? (
                          <ChevronUp size={14} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={14} aria-hidden="true" />
                        )}
                      </button>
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

                  {submission.mode === 'live' && showSummary && submittedSummary.length > 0 && (
                    <div className="forms-summary-wrap">
                      <dl className="forms-summary-list">
                        {submittedSummary.map((entry) => (
                          <div key={entry.label} className="forms-summary-item">
                            <dt className="forms-summary-label">{entry.label}</dt>
                            <dd className="forms-summary-value">{entry.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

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
                <form ref={formRef} className="forms-fields" onSubmit={handleSubmit} noValidate>
                  {hasDraft && (
                    <div className="forms-draft-bar">
                      <span className="forms-draft-status">
                        <Check size={13} aria-hidden="true" />
                        <span>draft saved</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm forms-draft-clear"
                        onClick={handleClearDraft}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>clear draft</span>
                      </button>
                    </div>
                  )}

                  {/* shared identity row */}
                  <div className="field">
                    <div className="forms-label-row">
                      <label htmlFor={`${baseId}-${mode}-handle`} className="label">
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
                    <div className="forms-handle-row">
                      <input
                        id={`${baseId}-${mode}-handle`}
                        name="discordHandle"
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="username or 17–20 digit id"
                        className={`input ${errors.discordUsername ? 'input-error' : ''}`}
                        value={currentHandleRaw}
                        onChange={(e) => {
                          const val = e.target.value;
                          checkSeqRef.current += 1;
                          setHandleCheck({ status: 'idle' });
                          clearFieldError('discordUsername');
                          if (mode === 'mod') {
                            setModValues((prev) => ({ ...prev, discordUsername: val }));
                          } else {
                            setAppealValues((prev) => ({ ...prev, discordUsername: val }));
                          }
                        }}
                        aria-required="true"
                        aria-invalid={Boolean(errors.discordUsername)}
                        aria-describedby={
                          errors.discordUsername
                            ? `${baseId}-${mode}-handle-err`
                            : `${baseId}-${mode}-handle-hint`
                        }
                      />
                      {canCheckHandle && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm forms-check-btn"
                          onClick={handleCheckDiscord}
                          disabled={isCheckingHandle || isSubmitting}
                        >
                          {isCheckingHandle ? (
                            <>
                              <Loader2 size={14} className="forms-spinner" aria-hidden="true" />
                              <span>checking…</span>
                            </>
                          ) : (
                            <span>check</span>
                          )}
                        </button>
                      )}
                    </div>
                    {errors.discordUsername ? (
                      <span
                        id={`${baseId}-${mode}-handle-err`}
                        className="field-error"
                        role="alert"
                      >
                        {errors.discordUsername}
                      </span>
                    ) : (
                      <div className="forms-handle-meta">
                        <span id={`${baseId}-${mode}-handle-hint`} className="field-hint">
                          {page.handleHint}
                        </span>
                        {isHandleVerified && (
                          <span className="forms-verified-pill" role="status">
                            <Check size={12} aria-hidden="true" />
                            <span>matched @{handleCheck.username}</span>
                          </span>
                        )}
                      </div>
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

                  {mode === 'mod' ? (
                    <>
                      <div className="forms-grid-2">
                        <div className="field">
                          <div className="forms-label-row">
                            <label htmlFor={`${baseId}-mod-age-tz`} className="label">
                              age range / timezone{' '}
                              <span className="forms-required-mark" aria-hidden="true">
                                *
                              </span>
                            </label>
                            <button
                              type="button"
                              className="forms-helper-toggle"
                              onClick={handleDetectTimezone}
                            >
                              <Globe size={13} aria-hidden="true" />
                              <span>detect timezone</span>
                            </button>
                          </div>
                          <input
                            id={`${baseId}-mod-age-tz`}
                            name="ageTimezone"
                            type="text"
                            maxLength={FIELD_LIMITS.ageTimezoneMax}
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
                            maxLength={FIELD_LIMITS.weeklyAvailabilityMax}
                            placeholder="e.g. 8–10 hrs/wk · evenings"
                            className={`input ${errors.weeklyAvailability ? 'input-error' : ''}`}
                            value={modValues.weeklyAvailability}
                            onChange={(e) => {
                              clearFieldError('weeklyAvailability');
                              setModValues((prev) => ({
                                ...prev,
                                weeklyAvailability: e.target.value,
                              }));
                            }}
                            aria-invalid={Boolean(errors.weeklyAvailability)}
                            aria-describedby={
                              errors.weeklyAvailability
                                ? `${baseId}-mod-availability-err`
                                : undefined
                            }
                          />
                          {errors.weeklyAvailability && (
                            <span
                              id={`${baseId}-mod-availability-err`}
                              className="field-error"
                              role="alert"
                            >
                              {errors.weeklyAvailability}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="field">
                        <div className="forms-label-row">
                          <label htmlFor={`${baseId}-mod-experience`} className="label">
                            prior moderation experience
                            <span className="forms-optional-tag">(optional)</span>
                          </label>
                          <CharCounter
                            value={modValues.priorExperience}
                            max={FIELD_LIMITS.priorExperienceMax}
                          />
                        </div>
                        <textarea
                          id={`${baseId}-mod-experience`}
                          name="priorExperience"
                          rows={3}
                          maxLength={FIELD_LIMITS.priorExperienceMax}
                          placeholder="any servers or communities you've moderated before (or leave blank)."
                          className={`textarea ${errors.priorExperience ? 'input-error' : ''}`}
                          value={modValues.priorExperience}
                          onChange={(e) => {
                            clearFieldError('priorExperience');
                            setModValues((prev) => ({ ...prev, priorExperience: e.target.value }));
                          }}
                          aria-invalid={Boolean(errors.priorExperience)}
                          aria-describedby={
                            errors.priorExperience ? `${baseId}-mod-experience-err` : undefined
                          }
                        />
                        {errors.priorExperience && (
                          <span
                            id={`${baseId}-mod-experience-err`}
                            className="field-error"
                            role="alert"
                          >
                            {errors.priorExperience}
                          </span>
                        )}
                      </div>

                      <div className="field">
                        <div className="forms-label-row">
                          <label htmlFor={`${baseId}-mod-scenario`} className="label">
                            two members start arguing in general chat during a giveaway — how do you
                            handle it?{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <CharCounter
                            value={modValues.scenarioAnswer}
                            min={FIELD_LIMITS.scenarioAnswerMin}
                            max={FIELD_LIMITS.scenarioAnswerMax}
                          />
                        </div>
                        <textarea
                          id={`${baseId}-mod-scenario`}
                          name="scenarioAnswer"
                          rows={4}
                          maxLength={FIELD_LIMITS.scenarioAnswerMax}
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
                        <div className="forms-label-row">
                          <label htmlFor={`${baseId}-mod-motivation`} className="label">
                            why do you want to help moderate {serverName}?{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <CharCounter
                            value={modValues.motivation}
                            min={FIELD_LIMITS.motivationMin}
                            max={FIELD_LIMITS.motivationMax}
                          />
                        </div>
                        <textarea
                          id={`${baseId}-mod-motivation`}
                          name="motivation"
                          rows={3}
                          maxLength={FIELD_LIMITS.motivationMax}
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
                            maxLength={FIELD_LIMITS.banDateMax}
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
                            maxLength={FIELD_LIMITS.banReasonMax}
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
                        <div className="forms-label-row">
                          <label htmlFor={`${baseId}-appeal-explanation`} className="label">
                            your appeal / why should we reconsider?{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <CharCounter
                            value={appealValues.appealExplanation}
                            min={FIELD_LIMITS.appealExplanationMin}
                            max={FIELD_LIMITS.appealExplanationMax}
                          />
                        </div>
                        <textarea
                          id={`${baseId}-appeal-explanation`}
                          name="appealExplanation"
                          rows={4}
                          maxLength={FIELD_LIMITS.appealExplanationMax}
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

                      <div className="field">
                        <label
                          htmlFor={`${baseId}-appeal-rules`}
                          className={`forms-checkbox-row ${
                            errors.agreedToRules ? 'forms-checkbox-row-error' : ''
                          }`}
                        >
                          <input
                            id={`${baseId}-appeal-rules`}
                            type="checkbox"
                            className="forms-checkbox-input"
                            checked={appealValues.agreedToRules}
                            onChange={(e) => {
                              clearFieldError('agreedToRules');
                              setAppealValues((prev) => ({
                                ...prev,
                                agreedToRules: e.target.checked,
                              }));
                            }}
                            aria-required="true"
                            aria-invalid={Boolean(errors.agreedToRules)}
                            aria-describedby={
                              errors.agreedToRules ? `${baseId}-appeal-rules-err` : undefined
                            }
                          />
                          <span className="forms-checkbox-text">
                            i have read the{' '}
                            <Link to="/rules" style={{ textDecoration: 'underline' }}>
                              server rules
                            </Link>{' '}
                            and agree to follow them if unbanned.{' '}
                            <span className="forms-required-mark" aria-hidden="true">
                              *
                            </span>
                          </span>
                        </label>
                        {errors.agreedToRules && (
                          <span
                            id={`${baseId}-appeal-rules-err`}
                            className="field-error"
                            role="alert"
                          >
                            {errors.agreedToRules}
                          </span>
                        )}
                      </div>
                    </>
                  )}

                  <div className="forms-footer">
                    <span className="forms-footer-note">
                      <Clock size={14} aria-hidden="true" />
                      {cooldown.isCoolingDown
                        ? `wait ${cooldown.secondsLeft}s before submitting again.`
                        : isEndpointConfigured
                          ? 'sent privately to staff.'
                          : 'validates & shows copyable bot json.'}
                    </span>

                    <div className="forms-actions">
                      <button
                        type="submit"
                        className={`btn ${mode === 'mod' ? 'btn-primary' : 'btn-brown'}`}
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
                            <span>
                              {mode === 'mod' ? 'submit mod application' : 'submit ban appeal'}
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

          {/* tailored sidebar */}
          <aside className="forms-sidebar" aria-label="form info">
            <div className="card-subtle forms-side-card">
              <h3 className="forms-side-title">
                <Bot size={17} style={{ color: 'var(--accent-fish)' }} aria-hidden="true" />
                <span>{mode === 'mod' ? 'what staff look for' : 'before you appeal'}</span>
              </h3>
              {mode === 'mod' ? (
                <ul className="forms-checklist">
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>
                      consistent activity, clear scenario reasoning, and familiarity with the{' '}
                      <Link to="/rules" className="rules-inline-link">
                        /rules
                      </Link>
                      .
                    </span>
                  </li>
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>submissions go directly to a private mod-only channel.</span>
                  </li>
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>staff will follow up with you on discord.</span>
                  </li>
                </ul>
              ) : (
                <ul className="forms-checklist">
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>be honest &amp; specific about what happened.</span>
                  </li>
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>no alt-account evasion (rule 10).</span>
                  </li>
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>submissions go privately to staff.</span>
                  </li>
                  <li>
                    <span className="forms-checklist-dot" aria-hidden="true" />
                    <span>
                      because you're banned from the server, keep discord friend requests open so
                      staff can reach out.
                    </span>
                  </li>
                </ul>
              )}

              <div className="forms-bot-meta">
                <div>
                  status:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>{statusLabel}</strong>
                </div>
              </div>
            </div>

            {isEndpointConfigured && isCustomBotMode && (
              <div className="card-subtle forms-side-card">
                <h3 className="forms-side-title">
                  <Search size={17} style={{ color: 'var(--accent-brown)' }} aria-hidden="true" />
                  <span>check status</span>
                </h3>

                <form className="forms-status-form" onSubmit={handleCheckStatus} noValidate>
                  <label htmlFor={`${baseId}-${mode}-status-code`} className="label">
                    tracking code
                  </label>
                  <div className="forms-status-row">
                    <input
                      id={`${baseId}-${mode}-status-code`}
                      name="trackingCode"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={`yopi-${mode === 'mod' ? 'm' : 'a'}-…`}
                      className="input mono forms-status-input"
                      value={statusCodeInput}
                      onChange={(e) => {
                        statusCheckSeqRef.current += 1;
                        setStatusChecking(false);
                        setStatusCodeInput(e.target.value);
                        setStatusResult(null);
                      }}
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-sm forms-check-btn"
                      disabled={statusChecking || !statusCodeInput.trim()}
                    >
                      {statusChecking ? (
                        <>
                          <Loader2 size={14} className="forms-spinner" aria-hidden="true" />
                          <span>checking…</span>
                        </>
                      ) : (
                        <span>check</span>
                      )}
                    </button>
                  </div>

                  {savedTrackingCode && (
                    <div className="forms-status-saved">
                      <span>
                        {normalizeTrackingCode(statusCodeInput) === savedTrackingCode
                          ? 'saved from your last submission'
                          : 'saved code stored in this browser'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm forms-status-forget"
                        onClick={handleForgetTrackingCode}
                      >
                        forget
                      </button>
                    </div>
                  )}
                </form>

                {statusResult && (
                  <div aria-live="polite">
                    {statusResult.ok ? (
                      (() => {
                        const meta = STATUS_META[statusResult.status];
                        return (
                          <div className="forms-status-result" role="status">
                            <div className="forms-status-result-head">
                              <span className={`pill ${meta.pillClass}`}>
                                {meta.liveDot && (
                                  <span
                                    className="status-dot status-dot-live"
                                    aria-hidden="true"
                                  />
                                )}
                                {meta.label}
                              </span>
                              <span className="forms-status-updated mono">
                                updated {formatStatusTimestamp(statusResult.updatedAt)}
                              </span>
                            </div>

                            <p className="forms-status-message">{meta.message}</p>

                            {(statusResult.status === 'accepted' ||
                              statusResult.status === 'rejected') &&
                              statusResult.publicNote && (
                                <p className="forms-status-note">{statusResult.publicNote}</p>
                              )}

                            {statusResult.status === 'accepted' && statusResult.inviteUrl && (
                              <a
                                href={statusResult.inviteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-primary btn-sm forms-status-invite"
                              >
                                <span>rejoin discord</span>
                                <ExternalLink size={14} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="forms-status-error" role="alert">
                        <AlertCircle
                          size={15}
                          className="forms-status-error-icon"
                          aria-hidden="true"
                        />
                        <span>{STATUS_ERROR_MESSAGES[statusResult.reason]}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
