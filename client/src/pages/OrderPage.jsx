import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import { fetchServices } from '../services/servicesApi.js';
import { submitBooking } from '../services/bookingsApi.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d\s\-()]{7,30}$/;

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

  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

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

  const validateForm = () => {
    const errors = {};
    if (form.customerName.trim().length < 2) {
      errors.customerName = 'Please enter your full name (at least 2 characters).';
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!PHONE_REGEX.test(form.phone.trim())) {
      errors.phone = 'Please enter a valid phone number (7–30 characters).';
    }
    if (!form.serviceSlug) {
      errors.serviceSlug = 'Please select a BIOVAULT service.';
    }
    if (form.sampleType.trim().length < 2) {
      errors.sampleType = 'Please specify the sample type.';
    }
    const qty = Number(form.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
      errors.quantity = 'Quantity must be a positive whole number (1–10000).';
    }
    if (form.preferredDate && form.preferredDate < todayMin) {
      errors.preferredDate = 'Preferred date cannot be in the past.';
    }
    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitError('');
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customerName: form.customerName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        organisation: form.organisation.trim(),
        location: form.location.trim(),
        serviceId: selectedServiceObj?._id || '',
        serviceSlug: form.serviceSlug,
        sampleType: form.sampleType.trim(),
        sampleDescription: form.sampleDescription.trim(),
        quantity: Number(form.quantity),
        additionalRequirements: form.additionalRequirements.trim(),
        preferredDate: form.preferredDate || null,
        emailConsent: Boolean(form.emailConsent),
        whatsappConsent: Boolean(form.whatsappConsent),
        website: form.website,
      };

      const result = await submitBooking(payload);
      if (result?.booking?.bookingId && result?.receiptToken) {
        navigate(
          `/order/receipt/${encodeURIComponent(result.booking.bookingId)}?token=${encodeURIComponent(result.receiptToken)}`,
          { replace: true },
        );
        return;
      }
      setConfirmation(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setSubmitError(
        error?.response?.data?.error?.message ||
          'We could not save your booking enquiry. Please verify your details and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewEnquiry = () => {
    setConfirmation(null);
    setSubmitError('');
    setFieldErrors({});
    setForm(INITIAL_FORM);
  };

  return (
    <div className="min-h-screen bg-[#FFFCF8] text-[#513758] overflow-x-clip">
      <HomeHeader />

      {/* Hero Header */}
      <section className="relative bg-[#FFFCF8] pt-28 pb-10 sm:pt-32 sm:pb-14 border-b border-[#51375B]/20">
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
                  className="rounded-xl border border-[#EF5373]/50 bg-[#EF5373]/15 p-4 text-sm text-[#F5F2F8]"
                >
                  {submitError}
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
                      type="text"
                      required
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
                      type="email"
                      required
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
                      type="tel"
                      required
                      maxLength={30}
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.phone && (
                      <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.phone}</p>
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
                      type="text"
                      maxLength={160}
                      value={form.organisation}
                      onChange={(e) => updateField('organisation', e.target.value)}
                      placeholder="University, research lab, or company"
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] placeholder:text-[#AE9ABB]/45 focus:border-[#768340] focus:outline-none"
                    />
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
                    type="text"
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

                <div>
                  <label
                    htmlFor="serviceSlug"
                    className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                  >
                    Select Service <span className="text-[#EF5373]">*</span>
                  </label>
                  <select
                    id="serviceSlug"
                    required
                    disabled={servicesLoading || services.length === 0}
                    value={form.serviceSlug}
                    onChange={(e) => updateField('serviceSlug', e.target.value)}
                    className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/90 px-4 py-3 text-sm text-[#F5F2F8] focus:border-[#768340] focus:outline-none disabled:opacity-60"
                  >
                    <option value="">
                      {servicesLoading ? 'Loading active services...' : '— Choose a service —'}
                    </option>
                    {services.map((service) => (
                      <option key={service._id || service.slug} value={service.slug}>
                        {service.name} ({service.category})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.serviceSlug && (
                    <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.serviceSlug}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="sampleType"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Sample Type <span className="text-[#EF5373]">*</span>
                    </label>
                    <input
                      id="sampleType"
                      type="text"
                      required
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
                      htmlFor="quantity"
                      className="block text-xs font-bold uppercase tracking-[0.14em] text-[#AE9ABB] mb-2"
                    >
                      Quantity <span className="text-[#EF5373]">*</span>
                    </label>
                    <input
                      id="quantity"
                      type="number"
                      min={1}
                      max={10000}
                      step={1}
                      required
                      value={form.quantity}
                      onChange={(e) => updateField('quantity', e.target.value)}
                      className="w-full rounded-xl border border-[#AE9ABB]/30 bg-[#060409]/70 px-4 py-3 text-sm text-[#F5F2F8] focus:border-[#768340] focus:outline-none"
                    />
                    {fieldErrors.quantity && (
                      <p className="mt-1.5 text-xs text-[#EF5373]">{fieldErrors.quantity}</p>
                    )}
                  </div>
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
                    type="text"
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
                    rows={3}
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
                    type="date"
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

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.emailConsent}
                    onChange={(e) => updateField('emailConsent', e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#AE9ABB]/50 accent-[#768340]"
                  />
                  <span className="text-sm text-[#F5F2F8]/90 leading-relaxed">
                    <strong>Email Confirmation Consent:</strong> I consent to receive a booking
                    enquiry confirmation and updates regarding this request via email.
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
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
