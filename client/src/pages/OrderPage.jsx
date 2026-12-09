import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import GlareHover from '../components/common/GlareHover.jsx';
import { fetchServices } from '../services/servicesApi.js';
import {
  getBookingIdempotencyStatus,
  submitBooking,
} from '../services/bookingsApi.js';
import {
  abandonAndClearSession,
  classifySubmissionError,
  clearIdempotencySession,
  ensureInitializedSession,
  markSessionSubmittedUncertain,
  pollIdempotencyStatus,
  readStoredSession,
  writeStoredSession,
} from '../services/idempotencySession.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9]{10}$/;
const ORGANISATION_REGEX = /^[A-Za-z\s&'.-]+$/;
const SAMPLE_TYPE_REGEX = /^[A-Za-z\s'().-]+$/;

function getLocalTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatEmailStatusLabel(status, emailConsent) {
  if (!emailConsent || status === 'skipped') {
    return 'Skipped (email confirmation not requested)';
  }
  if (status === 'sent') {
    return 'Confirmation email sent';
  }
  if (status === 'not_configured') {
    return 'Email service not yet configured (enquiry saved in database)';
  }
  if (status === 'failed') {
    return 'Email delivery failed (enquiry saved in database)';
  }
  return 'Pending';
}

const INITIAL_FORM = {
  customerName: '',
  email: '',
  phone: '',
  organisation: '',
  location: '',
  serviceSlug: '',
  sampleType: '',
  sampleDescription: '',
  quantity: '1',
  additionalRequirements: '',
  preferredDate: '',
  emailConsent: false,
  whatsappConsent: false,
  website: '', // honeypot
};

export default function OrderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedParam = (searchParams.get('service') || '').trim().toLowerCase();

  const [services, setServices] = useState([]);
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesError, setServicesError] = useState('');

  // --- Multi‑service selection state ---
  const [selectedServices, setSelectedServices] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);

  // Helper: add a service (if not already selected)
  const addService = (svc) => {
    if (selectedServices.find(s => s.serviceId === svc._id)) return; // duplicate guard
    setSelectedServices(prev => [
      ...prev,
      {
        serviceId: svc._id,
        serviceSlug: svc.slug,
        serviceName: svc.name,
        quantity: 1,
        price: svc.price,
        priceStatus: svc.priceStatus,
      },
    ]);
    if (fieldErrors.services) {
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next.services;
        return next;
      });
    }
  };

  // Helper: remove a service
  const removeService = (serviceId) => {
    setSelectedServices(prev => prev.filter(s => s.serviceId !== serviceId));
  };

  // Helper: update quantity for a service
  const updateQuantity = (serviceId, qty) => {
    setSelectedServices(prev =>
      prev.map(s => (s.serviceId === serviceId ? { ...s, quantity: qty } : s))
    );
  };

  // Pre‑select service if URL param present (same logic as before)
  useEffect(() => {
    if (preselectedParam && services.length) {
      const match = services.find(
        (s) => s.slug?.toLowerCase() === preselectedParam || String(s._id || '').toLowerCase() === preselectedParam,
      );
      if (match && !selectedServices.find(s => s.serviceId === match._id)) {
        addService(match);
      }
    }
  }, [preselectedParam, services]);

  // Validation for services (ensure at least one selected)
  const validateServices = () => {
    const errors = {};
    if (selectedServices.length === 0) {
      errors.services = 'Please select at least one BIOVAULT service.';
    } else {
      selectedServices.forEach((svc, idx) => {
        if (!Number.isInteger(svc.quantity) || svc.quantity < 1 || svc.quantity > 10000) {
          errors[`services[${idx}].quantity`] = 'Quantity must be a positive whole number (1–10000).';
        }
      });
    }
    return errors;
  };

  // --- Updated handleSubmit to send multi‑service payload ---
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitError('');

    const { errors: fieldErrs, items } = buildValidationResult(form, selectedServices);
    if (Object.keys(fieldErrs).length > 0) {
      setFieldErrors(fieldErrs);
      setValidationDismissed(false);
      // Scroll form alert into view and focus first invalid field
      setTimeout(() => {
        if (validationAlertRef.current) {
          validationAlertRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        const firstId = items[0]?.elementId;
        if (firstId) {
          const el = document.getElementById(firstId);
          if (el && typeof el.focus === 'function') {
            el.focus({ preventScroll: true });
          }
        }
      }, 0);
      return;
    }

    setSubmitting(true);
    setUncertainSessionActive(false);
    try {
      // Gate: ensure server-side idempotency initialization succeeded before dispatching POST
      const activeSession = await ensureInitializedSession();

      const payload = {
        customerName: form.customerName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        organisation: form.organisation.trim(),
        location: form.location.trim(),
        // Legacy fallback (first service) – kept for backward compatibility
        serviceId: selectedServices[0]?.serviceId || '',
        serviceSlug: selectedServices[0]?.serviceSlug || '',
        services: selectedServices.map(s => ({
          serviceId: s.serviceId,
          serviceSlug: s.serviceSlug,
          quantity: s.quantity,
        })),
        sampleType: form.sampleType.trim(),
        sampleDescription: form.sampleDescription.trim(),
        // quantity field is kept only for legacy single‑service bookings; value is ignored by backend when services array present
        quantity: selectedServices[0]?.quantity || 1,
        additionalRequirements: form.additionalRequirements.trim(),
        preferredDate: form.preferredDate || null,
        emailConsent: Boolean(form.emailConsent),
        whatsappConsent: Boolean(form.whatsappConsent),
        website: form.website,
      };

      markSessionSubmittedUncertain();

      const result = await submitBooking(payload, {
        idempotencyKey: activeSession.idempotencyKey,
        recoveryToken: activeSession.recoveryToken,
      });
      if (result?.booking?.bookingId && result?.receiptToken) {
        clearIdempotencySession();
        navigate(
          `/order/receipt/${encodeURIComponent(result.booking.bookingId)}#token=${encodeURIComponent(result.receiptToken)}`,
          { replace: true },
        );
        return;
      }
      clearIdempotencySession();
      setConfirmation(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const classified = classifySubmissionError(error);
      const currentSession = readStoredSession();

      if (classified.category === 'in_flight' && currentSession?.idempotencyKey) {
        setSubmitError('Your booking enquiry is currently being finalized. Checking confirmation status...');
        const pollOutcome = await pollIdempotencyStatus(
          currentSession.idempotencyKey,
          currentSession.recoveryToken,
        );
        if (pollOutcome.outcome === 'completed' && pollOutcome.data) {
          clearIdempotencySession();
          navigate(
            `/order/receipt/${encodeURIComponent(pollOutcome.data.bookingId)}#token=${encodeURIComponent(pollOutcome.data.receiptToken)}`,
            { replace: true },
          );
          return;
        }
        setUncertainSessionActive(true);
        setSubmitError(
          'Your submission is still being processed or waiting on network confirmation. Please check status or retry.',
        );
      } else if (classified.category === 'definitive_rejection') {
        if (currentSession?.idempotencyKey && currentSession.state === 'submitted_uncertain') {
          writeStoredSession({ ...currentSession, state: 'initialized' });
        }
        setSubmitError(
          classified.message ||
          'We could not save your booking enquiry. Please verify your details and try again.',
        );
      } else if (classified.category === 'payload_mismatch') {
        setUncertainSessionActive(true);
        setSubmitError(
          classified.message ||
          'This session was already used for different details. Please check your previous submission or start a new enquiry.',
        );
      } else if (classified.category === 'terminal_session') {
        clearIdempotencySession();
        setUncertainSessionActive(false);
        setSubmitError(
          classified.message ||
          'Your previous booking session ended. We have prepared a fresh session — please submit again.',
        );
        ensureInitializedSession().catch(() => { });
      } else {
        // Uncertain network / proxy / timeout outcome: NEVER rotate key silently
        setUncertainSessionActive(true);
        setSubmitError(classified.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // --- UI Rendering helpers ---
  const renderServiceOptions = () => (
    <select
      id="service-selector"
      name="serviceSelector"
      autoComplete="off"
      value=""
      onChange={e => {
        const chosen = services.find(s => s._id === e.target.value);
        if (chosen) addService(chosen);
        e.target.value = '';
      }}
      disabled={servicesLoading || !!servicesError}
      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/90 px-4 py-3 text-sm text-[#F5F2F8] focus:border-[#768340] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#768340] disabled:opacity-60"
    >
      <option value="" disabled>Select a service to add</option>
      {services
        .filter(s => !selectedServices.find(sel => sel.serviceId === s._id))
        .map(s => (
          <option key={s._id} value={s._id}>{s.name}</option>
        ))}
    </select>
  );

  const renderSelectedSummary = () => {
    const pricedServices = selectedServices.filter(s => s.priceStatus !== 'quote_only');
    const subtotal = pricedServices.reduce((sum, s) => sum + s.price * s.quantity, 0);
    const hasQuoteOnly = selectedServices.some(s => s.priceStatus === 'quote_only');
    const allQuoteOnly = selectedServices.every(s => s.priceStatus === 'quote_only');

    return (
      <div className="rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/60 overflow-hidden mt-1">
        {/* Column headings — hidden on mobile */}
        <div className="hidden sm:grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-4 pt-3 pb-2 border-b border-[#AE9ABB]/15 text-[10px] font-bold uppercase tracking-[0.14em] text-[#AE9ABB]">
          <span>Service</span>
          <span className="w-28 text-right">Unit Price</span>
          <span className="w-28 text-center">Qty</span>
          <span className="w-24 text-right">Line Total</span>
          <span className="w-8" />
        </div>

        {/* Service rows */}
        {selectedServices.map((s, idx) => (
          <div
            key={s.serviceId}
            className={`flex flex-col sm:grid sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center gap-y-2.5 sm:gap-y-0 gap-x-3 px-4 py-3 text-sm text-[#F5F2F8]${idx < selectedServices.length - 1 ? ' border-b border-[#AE9ABB]/10' : ''}`}
          >
            {/* Name */}
            <span className="leading-snug font-medium break-words">{s.serviceName}</span>

            {/* Unit price */}
            <div className="flex items-center justify-between sm:block sm:w-28 sm:text-right text-[#AE9ABB] text-xs sm:text-sm">
              <span className="sm:hidden text-[10px] uppercase tracking-[0.12em] text-[#AE9ABB]/75">Unit Price</span>
              <span>
                {s.priceStatus === 'quote_only' ? (
                  <span className="italic">Price on Request</span>
                ) : (
                  <>₹{s.price.toLocaleString('en-IN')}</>
                )}
              </span>
            </div>

            {/* Qty stepper: [ - ] [ 1 ] [ + ] */}
            <div className="flex items-center justify-between sm:justify-center sm:w-28">
              <span className="sm:hidden text-[10px] uppercase tracking-[0.12em] text-[#AE9ABB]/75">Quantity</span>
              <div className="inline-flex items-center rounded-lg border border-[#AE9ABB]/35 bg-[#1a0d26] overflow-hidden">
                <button
                  type="button"
                  onClick={() => updateQuantity(s.serviceId, Math.max(1, s.quantity - 1))}
                  disabled={s.quantity <= 1}
                  aria-label={`Decrease quantity for ${s.serviceName}`}
                  className="flex items-center justify-center h-8 w-8 text-sm font-bold text-[#F5F2F8] hover:bg-[#5A3798]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#768340] disabled:opacity-35 disabled:cursor-not-allowed transition"
                >
                  −
                </button>
                <input
                  id={`qty-${s.serviceId}`}
                  name={`quantity-${s.serviceId}`}
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  autoComplete="off"
                  value={s.quantity}
                  onChange={e => {
                    const q = parseInt(e.target.value, 10);
                    if (!Number.isNaN(q) && q >= 1 && q <= 10000) {
                      updateQuantity(s.serviceId, q);
                    }
                  }}
                  onBlur={e => {
                    const q = parseInt(e.target.value, 10);
                    if (Number.isNaN(q) || q < 1) {
                      updateQuantity(s.serviceId, 1);
                    } else if (q > 10000) {
                      updateQuantity(s.serviceId, 10000);
                    }
                  }}
                  className="w-11 h-8 bg-[#1a0d26] text-[#F5F2F8] text-sm font-semibold text-center border-x border-[#AE9ABB]/25 focus:border-[#768340] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  aria-label={`Quantity for ${s.serviceName}`}
                />
                <button
                  type="button"
                  onClick={() => updateQuantity(s.serviceId, Math.min(10000, s.quantity + 1))}
                  disabled={s.quantity >= 10000}
                  aria-label={`Increase quantity for ${s.serviceName}`}
                  className="flex items-center justify-center h-8 w-8 text-sm font-bold text-[#F5F2F8] hover:bg-[#5A3798]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#768340] disabled:opacity-35 disabled:cursor-not-allowed transition"
                >
                  +
                </button>
              </div>
            </div>

            {/* Line total */}
            <div className="flex items-center justify-between sm:block sm:w-24 sm:text-right font-semibold">
              <span className="sm:hidden text-[10px] uppercase tracking-[0.12em] text-[#AE9ABB]/75">Line Total</span>
              <span>
                {s.priceStatus === 'quote_only' ? (
                  <span className="text-[#AE9ABB] text-xs italic">—</span>
                ) : (
                  <>₹{(s.price * s.quantity).toLocaleString('en-IN')}</>
                )}
              </span>
            </div>

            {/* Remove */}
            <div className="flex justify-end sm:w-8">
              <button
                type="button"
                onClick={() => removeService(s.serviceId)}
                aria-label={`Remove ${s.serviceName}`}
                className="flex items-center justify-center h-7 w-7 rounded-full text-[#AE9ABB] hover:text-[#EF5373] hover:bg-[#EF5373]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#768340] transition text-xs font-bold"
              >
                ✕
              </button>
            </div>
          </div>
        ))}

        {/* Subtotal footer */}
        <div className="border-t border-[#AE9ABB]/20 px-4 py-3 space-y-1">
          {allQuoteOnly ? (
            <p className="text-sm font-semibold text-[#AE9ABB]">
              Final quotation amount: <span className="text-[#F5F2F8]">Pending BIOVAULT confirmation</span>
            </p>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] font-bold">
                {hasQuoteOnly ? 'Priced services subtotal' : 'Estimated Subtotal'}
              </span>
              <span className="text-base font-bold text-[#F5F2F8]">₹{subtotal.toLocaleString('en-IN')}</span>
            </div>
          )}
          {hasQuoteOnly && !allQuoteOnly && (
            <p className="text-xs text-[#EF5373]/90">
              Services marked "Price on Request" are excluded from the subtotal and require BIOVAULT confirmation.
            </p>
          )}
          <p className="text-xs text-[#AE9ABB]/75 leading-relaxed">
            This is an estimated quotation only. Final pricing will be confirmed by BIOVAULT after review.
          </p>
        </div>
      </div>
    );
  };

  // --- Existing UI code (unchanged) ---
  // ... keep the rest of the component (customer fields, etc.) as before, but replace the old service dropdown with the new UI pieces below where the form previously displayed the single service selector.

  // In the JSX return, replace the single‑service select block with:
  // {renderServiceOptions()}
  // {selectedServices.length > 0 && renderSelectedSummary()}


  const [fieldErrors, setFieldErrors] = useState({});
  const [validationDismissed, setValidationDismissed] = useState(false);
  const validationAlertRef = useRef(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [uncertainSessionActive, setUncertainSessionActive] = useState(false);
  const [recoveringStatus, setRecoveringStatus] = useState(false);
  const [abandoningSession, setAbandoningSession] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const stored = readStoredSession();

    if (stored?.state === 'submitted_uncertain' && stored.idempotencyKey) {
      setRecoveringStatus(true);
      getBookingIdempotencyStatus(stored.idempotencyKey, stored.recoveryToken, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (res?.status === 'completed' && res?.bookingId && res?.receiptToken) {
            clearIdempotencySession();
            navigate(
              `/order/receipt/${encodeURIComponent(res.bookingId)}#token=${encodeURIComponent(res.receiptToken)}`,
              { replace: true },
            );
            return;
          }
          if (res?.status === 'in_progress') {
            const pollOutcome = await pollIdempotencyStatus(
              stored.idempotencyKey,
              stored.recoveryToken,
              { signal: controller.signal },
            );
            if (pollOutcome.outcome === 'completed' && pollOutcome.data) {
              clearIdempotencySession();
              navigate(
                `/order/receipt/${encodeURIComponent(pollOutcome.data.bookingId)}#token=${encodeURIComponent(pollOutcome.data.receiptToken)}`,
                { replace: true },
              );
              return;
            }
          }
          setUncertainSessionActive(true);
          setSubmitError(
            'Your previous booking submission status could not be confirmed yet. You may complete/resubmit your details safely or cancel the pending request below.',
          );
        })
        .catch((err) => {
          if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          const code = err?.response?.data?.error?.code;
          if (
            code === 'IDEMPOTENCY_KEY_EXPIRED' ||
            code === 'IDEMPOTENCY_KEY_ABANDONED'
          ) {
            clearIdempotencySession();
            ensureInitializedSession().catch(() => { });
            return;
          }
          // For 404 or network drop, keep stored credentials and let user retry or abandon explicitly
          setUncertainSessionActive(true);
          setSubmitError(
            'A previous submission attempt was detected, but confirmation is not yet complete. Re-submit your enquiry using the preserved session or cancel it below.',
          );
        })
        .finally(() => {
          setRecoveringStatus(false);
        });
    } else {
      ensureInitializedSession().catch(() => {
        // Silent background preparation; submitBooking will retry with the same initRequestId if needed
      });
    }

    return () => controller.abort();
  }, [navigate]);

  const todayMin = useMemo(() => getLocalTodayString(), []);

  const loadServices = useCallback(async (signal) => {
    setServicesLoading(true);
    setServicesError('');
    try {
      const data = await fetchServices({ signal });
      const activeList = Array.isArray(data?.services) ? data.services : [];
      setServices(activeList);

      if (preselectedParam) {
        const match = activeList.find(
          (s) =>
            s.slug?.toLowerCase() === preselectedParam ||
            String(s._id || '').toLowerCase() === preselectedParam,
        );
        if (match) {
          setForm((prev) => ({ ...prev, serviceSlug: match.slug }));
        }
      }
    } catch (error) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
      setServicesError(
        error?.response?.data?.error?.message ||
        'Unable to load active BIOVAULT services. Please check your connection and try again.',
      );
    } finally {
      setServicesLoading(false);
    }
  }, [preselectedParam]);

  useEffect(() => {
    const controller = new AbortController();
    loadServices(controller.signal);
    return () => controller.abort();
  }, [loadServices]);

  const selectedServiceObj = useMemo(
    () => services.find((s) => s.slug === form.serviceSlug) || null,
    [form.serviceSlug, services],
  );

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const buildValidationResult = (currentForm, currentServices) => {
    const errors = {};
    const items = [];

    const addIssue = (field, label, message, kind, elementId) => {
      errors[field] = message;
      items.push({ field, label, message, kind, elementId });
    };

    const trimmedName = currentForm.customerName.trim();
    if (!trimmedName) {
      addIssue('customerName', 'Full Name', 'Full name is required.', 'missing', 'customerName');
    } else if (trimmedName.length < 2) {
      addIssue('customerName', 'Full Name', 'Please enter your full name (at least 2 characters).', 'invalid', 'customerName');
    }

    const trimmedEmail = currentForm.email.trim();
    if (!trimmedEmail) {
      addIssue('email', 'Email Address', 'Email address is required.', 'missing', 'email');
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      addIssue('email', 'Email Address', 'Please enter a valid email address.', 'invalid', 'email');
    }

    const trimmedPhone = currentForm.phone.trim();
    if (!trimmedPhone) {
      addIssue('phone', 'Phone Number', 'Phone number is required.', 'missing', 'phone');
    } else if (!PHONE_REGEX.test(trimmedPhone)) {
      addIssue('phone', 'Phone Number', 'Phone number must contain exactly 10 digits (0–9 only).', 'invalid', 'phone');
    }

    const trimmedOrg = currentForm.organisation.trim();
    if (trimmedOrg && !ORGANISATION_REGEX.test(trimmedOrg)) {
      addIssue(
        'organisation',
        'Institution / Organisation',
        "Institution / Organisation may only contain English letters, spaces, &, -, ', and .",
        'invalid',
        'organisation',
      );
    }

    if (currentServices.length === 0) {
      addIssue('services', 'Selected Services', 'Please select at least one BIOVAULT service.', 'missing', 'service-selector');
    } else {
      currentServices.forEach((svc, idx) => {
        if (!Number.isInteger(svc.quantity) || svc.quantity < 1 || svc.quantity > 10000) {
          addIssue(
            `services[${idx}].quantity`,
            `${svc.serviceName} Quantity`,
            'Quantity must be a positive whole number (1–10000).',
            'invalid',
            `qty-${svc.serviceId}`,
          );
        }
      });
    }

    const trimmedSample = currentForm.sampleType.trim();
    if (!trimmedSample) {
      addIssue('sampleType', 'Sample Type', 'Sample type is required.', 'missing', 'sampleType');
    } else if (trimmedSample.length < 2 || !SAMPLE_TYPE_REGEX.test(trimmedSample) || !/[A-Za-z]/.test(trimmedSample)) {
      addIssue(
        'sampleType',
        'Sample Type',
        'Sample type may only contain English letters, spaces, hyphens, apostrophes, periods, and parentheses (no numbers or special characters).',
        'invalid',
        'sampleType',
      );
    }

    if (currentForm.preferredDate && currentForm.preferredDate < todayMin) {
      addIssue('preferredDate', 'Preferred Date', 'Preferred date cannot be in the past.', 'invalid', 'preferredDate');
    }

    if (!currentForm.emailConsent) {
      addIssue(
        'emailConsent',
        'Email Confirmation Consent',
        'Email confirmation consent is required before submitting a booking.',
        'missing',
        'emailConsent',
      );
    }

    return { errors, items };
  };

  // Live validation items derived from currently active fieldErrors so the alert updates/disappears as the user fixes fields
  const activeValidationItems = useMemo(() => {
    const errorKeys = Object.keys(fieldErrors);
    if (errorKeys.length === 0) return [];
    const { items } = buildValidationResult(form, selectedServices);
    return items.filter((item) => Boolean(fieldErrors[item.field]));
  }, [fieldErrors, form, selectedServices, todayMin]);

  const missingValidationItems = activeValidationItems.filter((i) => i.kind === 'missing');
  const invalidValidationItems = activeValidationItems.filter((i) => i.kind === 'invalid');

  const handleCheckUncertainStatus = async () => {
    const stored = readStoredSession();
    if (!stored?.idempotencyKey || recoveringStatus || abandoningSession) return;
    setRecoveringStatus(true);
    try {
      const res = await getBookingIdempotencyStatus(stored.idempotencyKey, stored.recoveryToken);
      if (res?.status === 'completed' && res?.bookingId && res?.receiptToken) {
        clearIdempotencySession();
        navigate(
          `/order/receipt/${encodeURIComponent(res.bookingId)}#token=${encodeURIComponent(res.receiptToken)}`,
          { replace: true },
        );
        return;
      }
      if (res?.status === 'in_progress') {
        setSubmitError('Your booking enquiry is still processing. Please check again in a moment.');
      } else {
        setSubmitError(
          'Your previous enquiry was not finalized yet. Click "Submit Booking Enquiry" to retry safely, or cancel below.',
        );
      }
    } catch (error) {
      const code = error?.response?.data?.error?.code;
      if (code === 'IDEMPOTENCY_KEY_ABANDONED' || code === 'IDEMPOTENCY_KEY_EXPIRED') {
        clearIdempotencySession();
        setUncertainSessionActive(false);
        setSubmitError('Previous submission session ended. Starting a fresh session.');
        ensureInitializedSession().catch(() => { });
      } else {
        setSubmitError(
          'Unable to verify status right now. Your submission key remains safely preserved.',
        );
      }
    } finally {
      setRecoveringStatus(false);
    }
  };

  const handleAbandonAndReset = async () => {
    if (abandoningSession || submitting) return;
    setAbandoningSession(true);
    try {
      const result = await abandonAndClearSession();
      if (result.action === 'already_completed' && result.data) {
        navigate(
          `/order/receipt/${encodeURIComponent(result.data.bookingId)}#token=${encodeURIComponent(result.data.receiptToken)}`,
          { replace: true },
        );
        return;
      }
      setUncertainSessionActive(false);
      setSubmitError('');
      setFieldErrors({});
      setValidationDismissed(false);
      ensureInitializedSession().catch(() => { });
    } catch {
      setSubmitError(
        'Could not confirm cancellation with the server because your connection was interrupted. Please reconnect before starting a new enquiry.',
      );
    } finally {
      setAbandoningSession(false);
    }
  };

  const handleNewEnquiry = () => {
    clearIdempotencySession();
    setConfirmation(null);
    setUncertainSessionActive(false);
    setSubmitError('');
    setFieldErrors({});
    setValidationDismissed(false);
    setForm(INITIAL_FORM);
    setSelectedServices([]);
    ensureInitializedSession().catch(() => { });
  };

  return (
    <div className="min-h-screen bg-[#060409] text-[#F5F2F8] overflow-x-clip">
      <HomeHeader />

      {/* Hero Header */}
      <section className="relative bg-[#060409] pt-28 pb-10 sm:pt-32 sm:pb-14 border-b border-[#AE9ABB]/20">
        <div className="w-[min(100%-2rem,960px)] mx-auto">
          <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#AE9ABB] mb-3">
            BIOVAULT / Service Enquiry &amp; Booking
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl font-semibold text-[#F5F2F8] leading-[1.02] mb-4">
            {confirmation ? 'Booking Enquiry Submitted' : 'Request a Laboratory Service'}
          </h1>
          <p className="max-w-2xl text-sm sm:text-base text-[#F5F2F8]/80 leading-relaxed">
            {confirmation
              ? 'Your enquiry has been recorded in the BIOVAULT database and is awaiting review by our scientific team.'
              : 'Submit your sample and service details below. This is a service enquiry — our team will review availability, turnaround, and formal quotation before confirming.'}
          </p>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-12 sm:py-16 bg-[#060409]">
        <div className="w-[min(100%-2rem,960px)] mx-auto">
          {confirmation ? (
            /* ── Confirmation View ────────────────────────────────────────── */
            <div className="rounded-2xl border border-[#768340]/60 bg-[#513758]/30 p-6 sm:p-10 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-6 mb-6 border-b border-[#AE9ABB]/20">
                <div>
                  <span className="inline-block rounded-full bg-[#768340] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white mb-2">
                    Booking Successfully Submitted
                  </span>
                  <h2 className="font-serif text-3xl font-semibold text-[#F5F2F8]">
                    Reference: {confirmation.booking.bookingId}
                  </h2>
                </div>
                <span className="rounded-full border border-[#AE9ABB]/40 bg-[#5A3798]/40 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#F5F2F8]">
                  Status: Pending Review
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-8 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Customer Name
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">
                    {confirmation.booking.customerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Selected Service
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">
                    {confirmation.booking.serviceName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Quantity
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">
                    {confirmation.booking.quantity}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Sample Type
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">
                    {confirmation.booking.sampleType}
                  </dd>
                </div>
                {confirmation.booking.preferredDate && (
                  <div>
                    <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                      Preferred Date (Requested)
                    </dt>
                    <dd className="font-semibold text-[#F5F2F8]">
                      {confirmation.booking.preferredDate}
                    </dd>
                  </div>
                )}
                {confirmation.booking.location && (
                  <div>
                    <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                      Location
                    </dt>
                    <dd className="font-semibold text-[#F5F2F8]">
                      {confirmation.booking.location}
                    </dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Email Notification Status
                  </dt>
                  <dd className="text-[#F5F2F8]/90">
                    {formatEmailStatusLabel(
                      confirmation.booking.emailNotificationStatus,
                      confirmation.booking.emailConsent,
                    )}
                  </dd>
                </div>
              </dl>

              <div className="rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/50 p-4 mb-6 text-xs text-[#F5F2F8]/80 leading-relaxed">
                <strong className="text-[#AE9ABB]">Important Notice:</strong> Submitting this
                booking is an enquiry/request only and does not mean the service, pricing, or
                preferred date has been confirmed. Please keep your booking reference{' '}
                <strong className="text-[#F5F2F8]">{confirmation.booking.bookingId}</strong> for
                future correspondence.
              </div>

              {/* WhatsApp click-to-chat ONLY when officially configured */}
              {confirmation.whatsapp?.available && confirmation.whatsapp?.url ? (
                <div className="mb-6 rounded-xl border border-[#768340]/50 bg-[#768340]/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-xs text-[#F5F2F8]/90 leading-relaxed">
                    You consented to WhatsApp follow-up. Click below to open WhatsApp with your
                    booking reference prefilled (you will need to press Send inside WhatsApp).
                  </p>
                  <a
                    href={confirmation.whatsapp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center justify-center rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-white hover:brightness-110 transition no-underline"
                  >
                    Continue on WhatsApp ↗
                  </a>
                </div>
              ) : (
                <p className="mb-6 text-xs text-[#AE9ABB]/80">
                  {confirmation.whatsapp?.status === 'not_configured'
                    ? 'WhatsApp follow-up contact is currently unavailable while official business contact details are being finalised.'
                    : null}
                </p>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleNewEnquiry}
                  className="rounded-full border border-[#AE9ABB]/45 px-5 py-2.5 text-xs font-semibold text-[#F5F2F8] hover:bg-[#F5F2F8]/10 transition"
                >
                  Submit Another Enquiry
                </button>
                <Link
                  to="/services"
                  className="inline-flex items-center rounded-full bg-[#5A3798] px-5 py-2.5 text-xs font-bold text-[#F5F2F8] hover:brightness-110 transition no-underline"
                >
                  Back to Services
                </Link>
              </div>
            </div>
          ) : (
            /* ── Booking Form ────────────────────────────────────────────── */
            <form
              onSubmit={handleSubmit}
              noValidate
              className="space-y-8 rounded-2xl border border-[#AE9ABB]/25 bg-[#513758]/20 p-6 sm:p-10"
            >
              {/* Hidden honeypot */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="booking-website">Leave this field blank</label>
                <input
                  id="booking-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                />
              </div>

              {servicesError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF5373]/50 bg-[#EF5373]/10 p-4 text-sm text-[#F5F2F8] flex flex-wrap items-center justify-between gap-3"
                >
                  <span>{servicesError}</span>
                  <button
                    type="button"
                    onClick={() => loadServices()}
                    className="rounded-full bg-[#768340] px-4 py-1.5 text-xs font-bold text-white"
                  >
                    Retry
                  </button>
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF5373]/50 bg-[#EF5373]/15 p-4 text-sm text-[#F5F2F8] space-y-3"
                >
                  <p>{submitError}</p>
                  {uncertainSessionActive && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleCheckUncertainStatus}
                        disabled={recoveringStatus || abandoningSession}
                        className="rounded-full bg-[#768340] px-4 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
                      >
                        {recoveringStatus ? 'Checking Status...' : 'Check Submission Status'}
                      </button>
                      <button
                        type="button"
                        onClick={handleAbandonAndReset}
                        disabled={recoveringStatus || abandoningSession}
                        className="rounded-full border border-[#AE9ABB]/50 px-4 py-1.5 text-xs font-semibold text-[#F5F2F8] hover:bg-[#F5F2F8]/10 disabled:opacity-60"
                      >
                        {abandoningSession ? 'Cancelling...' : 'Cancel Pending & Start Over'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeValidationItems.length > 0 && !validationDismissed && (
                <div ref={validationAlertRef} tabIndex={-1} className="focus:outline-none">
                  <GlareHover className="rounded-xl shadow-xl" duration={600}>
                    <div
                      role="alert"
                      aria-live="polite"
                      className="rounded-xl border border-[#AE9ABB]/45 bg-[var(--bv-english-violet)] p-5 sm:p-6 text-[#F5F2F8]"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#AE9ABB]">
                            Validation Summary
                          </p>
                          <p className="text-sm sm:text-base font-semibold text-[#F5F2F8] leading-snug">
                            Some required information is missing or invalid. Please check the highlighted fields and try again.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setValidationDismissed(true)}
                          aria-label="Dismiss validation alert"
                          className="shrink-0 flex items-center justify-center h-8 w-8 rounded-full border border-[#AE9ABB]/35 text-[#F5F2F8] hover:bg-[#F5F2F8]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#768340] transition text-xs font-bold"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                        {missingValidationItems.length > 0 && (
                          <div className="rounded-lg border border-[#AE9ABB]/25 bg-[#060409]/35 p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2">
                              Missing Required Fields ({missingValidationItems.length})
                            </p>
                            <ul className="space-y-1.5 list-disc list-inside text-[#F5F2F8]/95">
                              {missingValidationItems.map((item) => (
                                <li key={item.field}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const el = document.getElementById(item.elementId);
                                      if (el) {
                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        el.focus({ preventScroll: true });
                                      }
                                    }}
                                    className="text-left underline decoration-[#AE9ABB]/60 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#768340] rounded"
                                  >
                                    <strong className="font-semibold">{item.label}</strong>
                                  </button>
                                  <span className="text-[#F5F2F8]/80"> — {item.message}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {invalidValidationItems.length > 0 && (
                          <div className="rounded-lg border border-[#EF5373]/40 bg-[#060409]/35 p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#EF5373] mb-2">
                              Invalid Entries ({invalidValidationItems.length})
                            </p>
                            <ul className="space-y-1.5 list-disc list-inside text-[#F5F2F8]/95">
                              {invalidValidationItems.map((item) => (
                                <li key={item.field}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const el = document.getElementById(item.elementId);
                                      if (el) {
                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        el.focus({ preventScroll: true });
                                      }
                                    }}
                                    className="text-left underline decoration-[#EF5373]/70 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#768340] rounded"
                                  >
                                    <strong className="font-semibold">{item.label}</strong>
                                  </button>
                                  <span className="text-[#F5F2F8]/80"> — {item.message}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </GlareHover>
                </div>
              )}

              {/* A. Customer Information */}
              <fieldset className="space-y-5">
                <legend className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8] pb-2 border-b border-[#AE9ABB]/20 w-full">
                  A. Customer Information
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="customerName"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Full Name <span className="text-[#EF5373]">*</span>
                    </label>
                    <input
                      id="customerName"
                      name="customerName"
                      type="text"
                      required
                      autoComplete="name"
                      maxLength={120}
                      value={form.customerName}
                      onChange={(e) => updateField('customerName', e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.customerName && (
                      <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.customerName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="email"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Email Address <span className="text-[#EF5373]">*</span>
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      maxLength={160}
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="name@institution.org"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="phone"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Phone Number <span className="text-[#EF5373]">*</span>
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      autoComplete="tel"
                      maxLength={10}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'phone-error' : undefined}
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="10-digit mobile number (e.g. 9876543210)"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.phone && (
                      <p id="phone-error" className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.phone}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="organisation"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Institution / Organisation{' '}
                      <span className="text-[10px] font-normal lowercase text-[#AE9ABB]/70">
                        (optional)
                      </span>
                    </label>
                    <input
                      id="organisation"
                      name="organisation"
                      type="text"
                      autoComplete="organization"
                      maxLength={160}
                      aria-invalid={Boolean(fieldErrors.organisation)}
                      aria-describedby={fieldErrors.organisation ? 'organisation-error' : undefined}
                      value={form.organisation}
                      onChange={(e) => updateField('organisation', e.target.value)}
                      placeholder="University, research lab, or company"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.organisation && (
                      <p id="organisation-error" className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.organisation}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="location"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Location{' '}
                    <span className="text-[10px] font-normal lowercase text-[#AE9ABB]/70">
                      (optional — city, laboratory, or address)
                    </span>
                  </label>
                  <input
                    id="location"
                    name="location"
                    type="text"
                    autoComplete="street-address"
                    maxLength={200}
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    placeholder="Enter city, institution, laboratory, or address"
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                  />
                </div>
              </fieldset>

              {/* B. Service Information */}
              <fieldset className="space-y-5 pt-2">
                <legend className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8] pb-2 border-b border-[#AE9ABB]/20 w-full">
                  B. Service Information
                </legend>

                {/* ── Multi-service selector ───────────────────────────── */}
                <div>
                  <label
                    htmlFor="service-selector"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Select Services <span className="text-[#EF5373]">*</span>
                  </label>
                  {renderServiceOptions()}
                  {fieldErrors.services && (
                    <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.services}</p>
                  )}
                </div>

                {selectedServices.length > 0 && renderSelectedSummary()}

                <div>
                  <label
                    htmlFor="sampleType"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Sample Type <span className="text-[#EF5373]">*</span>
                  </label>
                  <input
                    id="sampleType"
                    name="sampleType"
                    type="text"
                    required
                    autoComplete="off"
                    maxLength={120}
                    value={form.sampleType}
                    onChange={(e) => updateField('sampleType', e.target.value)}
                    placeholder="e.g. Pure agar slant, broth, extracted DNA"
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                  />
                  {fieldErrors.sampleType && (
                    <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.sampleType}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="sampleDescription"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Sample Description{' '}
                    <span className="text-[10px] font-normal lowercase text-[#AE9ABB]/70">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="sampleDescription"
                    name="sampleDescription"
                    type="text"
                    autoComplete="off"
                    maxLength={1000}
                    value={form.sampleDescription}
                    onChange={(e) => updateField('sampleDescription', e.target.value)}
                    placeholder="Source, growth medium, or organism notes if known"
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="additionalRequirements"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Additional Requirements{' '}
                    <span className="text-[10px] font-normal lowercase text-[#AE9ABB]/70">
                      (optional)
                    </span>
                  </label>
                  <textarea
                    id="additionalRequirements"
                    name="additionalRequirements"
                    rows={3}
                    autoComplete="off"
                    maxLength={1500}
                    value={form.additionalRequirements}
                    onChange={(e) => updateField('additionalRequirements', e.target.value)}
                    placeholder="Specific primers, storage conditions, reporting format, or timeline notes"
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                  />
                </div>
              </fieldset>

              {/* C. Preferred Date */}
              <fieldset className="space-y-3 pt-2">
                <legend className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8] pb-2 border-b border-[#AE9ABB]/20 w-full">
                  C. Preferred Date
                </legend>
                <div className="max-w-xs">
                  <label
                    htmlFor="preferredDate"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Preferred Date{' '}
                    <span className="text-[10px] font-normal lowercase text-[#AE9ABB]/70">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="preferredDate"
                    name="preferredDate"
                    type="date"
                    autoComplete="off"
                    min={todayMin}
                    value={form.preferredDate}
                    onChange={(e) => updateField('preferredDate', e.target.value)}
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] focus:border-[#768340] focus:outline-none [color-scheme:dark]"
                  />
                  {fieldErrors.preferredDate && (
                    <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.preferredDate}</p>
                  )}
                </div>
                <p className="text-xs text-[#AE9ABB]/85 leading-relaxed">
                  Please note: this is a preferred/requested date only, not a confirmed appointment
                  or guaranteed delivery date.
                </p>
              </fieldset>

              {/* D. Customer Consent */}
              <fieldset className="space-y-4 pt-2">
                <legend className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8] pb-2 border-b border-[#AE9ABB]/20 w-full">
                  D. Customer Consent
                </legend>

                <div>
                  <label htmlFor="emailConsent" className="flex items-start gap-3 cursor-pointer">
                    <input
                      id="emailConsent"
                      name="emailConsent"
                      type="checkbox"
                      required
                      aria-invalid={Boolean(fieldErrors.emailConsent)}
                      aria-describedby={fieldErrors.emailConsent ? 'emailConsent-error' : undefined}
                      checked={form.emailConsent}
                      onChange={(e) => updateField('emailConsent', e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-[#AE9ABB]/50 accent-[#768340]"
                    />
                    <span className="text-sm text-[#F5F2F8]/90 leading-relaxed">
                      <strong>Email Confirmation Consent <span className="text-[#EF5373]">*</span>:</strong> I consent to receive a booking
                      enquiry confirmation and updates regarding this request via email.
                    </span>
                  </label>
                  {fieldErrors.emailConsent && (
                    <p id="emailConsent-error" className="mt-1.5 ml-7 text-xs text-[#EF5373]">
                      {fieldErrors.emailConsent}
                    </p>
                  )}
                </div>

                <label htmlFor="whatsappConsent" className="flex items-start gap-3 cursor-pointer">
                  <input
                    id="whatsappConsent"
                    name="whatsappConsent"
                    type="checkbox"
                    checked={form.whatsappConsent}
                    onChange={(e) => updateField('whatsappConsent', e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#AE9ABB]/50 accent-[#768340]"
                  />
                  <span className="text-sm text-[#F5F2F8]/90 leading-relaxed">
                    <strong>WhatsApp Follow-up Consent:</strong> I consent to follow-up
                    communication regarding this booking enquiry via WhatsApp (never automated;
                    no promotional messages).
                  </span>
                </label>

                <p className="text-xs text-[#AE9ABB]/80 leading-relaxed">
                  Your details will only be used for the requested booking enquiry and associated
                  scientific communications.
                </p>
              </fieldset>

              <div className="pt-4 border-t border-[#AE9ABB]/20 flex flex-wrap items-center justify-between gap-4">
                <Link
                  to="/services"
                  className="text-xs font-semibold text-[#AE9ABB] hover:text-[#F5F2F8] transition"
                >
                  ← Browse Services Catalogue
                </Link>
                <button
                  type="submit"
                  disabled={submitting || servicesLoading}
                  className="rounded-full bg-[#768340] px-7 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Submitting Booking Enquiry...' : 'Submit Booking Enquiry'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <Footer />
    </div>
  );
}
