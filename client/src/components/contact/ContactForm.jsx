import { useState } from 'react';
import { submitEnquiry } from '../../services/contactApi.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9]{10}$/;

const INITIAL_FORM_STATE = {
  fullName: '',
  email: '',
  phone: '',
  institution: '',
  subject: '',
  message: '',
  website: '', // Honeypot field
};

export default function ContactForm() {
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  function validate(values) {
    const errors = {};
    const trimmedName = values.fullName.trim();
    const trimmedEmail = values.email.trim();
    const trimmedPhone = values.phone.trim();
    const trimmedSubject = values.subject.trim();
    const trimmedMessage = values.message.trim();

    if (!trimmedName) {
      errors.fullName = 'Full Name is required.';
    } else if (trimmedName.length < 2) {
      errors.fullName = 'Full Name must be at least 2 characters.';
    }

    if (!trimmedEmail) {
      errors.email = 'Email Address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address (e.g. researcher@lab.ac.in).';
    }

    if (!trimmedPhone) {
      errors.phone = 'Phone Number is required.';
    } else if (!PHONE_REGEX.test(trimmedPhone)) {
      errors.phone = 'Phone number must contain exactly 10 digits.';
    }

    if (!trimmedSubject) {
      errors.subject = 'Subject is required.';
    }

    if (!trimmedMessage) {
      errors.message = 'Message is required.';
    }

    return errors;
  }

  function handleChange(e) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
    if (serverError) {
      setServerError('');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    // Check honeypot
    if (formData.website.trim() !== '') {
      return;
    }

    const errors = validate(formData);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setServerError('');
    setIsSubmitting(true);

    const payload = {
      fullName: formData.fullName.trim(),
      email: formData.email.trim().toLowerCase(),
      phone: formData.phone.trim(),
      institution: formData.institution.trim(),
      subject: formData.subject.trim(),
      message: formData.message.trim(),
      website: formData.website,
    };

    try {
      const result = await submitEnquiry(payload);
      setSuccessInfo({
        message: result?.message || 'Enquiry submitted successfully.',
        enquiryReference: result?.enquiryReference || '',
      });
      setFormData(INITIAL_FORM_STATE);
    } catch (err) {
      const serverMsg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        (err?.message === 'Network Error'
          ? 'Unable to connect to the BIOVAULT server. Please check your internet connection and try again.'
          : 'Failed to submit your enquiry. Please check your details and try again.');
      setServerError(serverMsg);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleReset() {
    setSuccessInfo(null);
    setServerError('');
    setFieldErrors({});
    setFormData(INITIAL_FORM_STATE);
  }

  if (successInfo) {
    return (
      <div
        className="rounded-2xl border border-[#768340]/50 bg-[#768340]/10 p-8 sm:p-10 text-[#F5F2F8] shadow-xl text-center max-w-2xl mx-auto"
        role="status"
        aria-live="polite"
      >
        <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-[#768340]/20 border border-[#768340]/60 flex items-center justify-center text-[#768340]">
          <svg
            className="w-8 h-8"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>

        <h3 className="font-serif text-3xl font-bold mb-3 text-white">
          Enquiry Received
        </h3>

        <p className="text-base text-[#F5F2F8]/85 mb-6 leading-relaxed">
          {successInfo.message} Our scientific team will review your requirement and follow up promptly.
        </p>

        {successInfo.enquiryReference && (
          <div className="bg-[#060409]/70 border border-[#AE9ABB]/30 rounded-xl p-4 mb-8 inline-block">
            <span className="text-xs uppercase tracking-widest text-[#AE9ABB] block mb-1">
              Your Reference Number
            </span>
            <span className="font-mono text-xl sm:text-2xl font-bold text-[#768340] tracking-wider">
              {successInfo.enquiryReference}
            </span>
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-6 py-3 text-sm font-bold text-[#060409] transition hover:brightness-110"
          >
            Send Another Enquiry
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 p-6 sm:p-10 shadow-xl text-[#F5F2F8] max-w-2xl mx-auto backdrop-blur-sm"
      aria-label="BIOVAULT Contact Enquiry Form"
    >
      {/* Server Error Alert */}
      {serverError && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200 flex items-start gap-3"
        >
          <svg
            className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 7.5h.008v.008H12v-.008z"
            />
          </svg>
          <p>{serverError}</p>
        </div>
      )}

      {/* Honeypot field (hidden from screen & assistives) */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <label htmlFor="form-website-hp">Website</label>
        <input
          id="form-website-hp"
          type="text"
          name="website"
          value={formData.website}
          onChange={handleChange}
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div className="space-y-6">
        {/* Full Name */}
        <div>
          <label
            htmlFor="fullName"
            className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
          >
            Full Name <span className="text-rose-400">*</span>
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            required
            autoComplete="name"
            value={formData.fullName}
            onChange={handleChange}
            placeholder="Dr. Jane Doe / Rajesh Kumar"
            aria-invalid={fieldErrors.fullName ? 'true' : 'false'}
            aria-describedby={fieldErrors.fullName ? 'fullName-error' : undefined}
            className={`w-full rounded-xl border px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340] ${
              fieldErrors.fullName ? 'border-rose-400' : 'border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60'
            }`}
          />
          {fieldErrors.fullName && (
            <p id="fullName-error" role="alert" className="mt-1.5 text-xs text-rose-300">
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        {/* Email & Phone grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
            >
              Email Address <span className="text-rose-400">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="researcher@lab.ac.in"
              aria-invalid={fieldErrors.email ? 'true' : 'false'}
              aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              className={`w-full rounded-xl border px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340] ${
                fieldErrors.email ? 'border-rose-400' : 'border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60'
              }`}
            />
            {fieldErrors.email && (
              <p id="email-error" role="alert" className="mt-1.5 text-xs text-rose-300">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="phone"
              className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
            >
              Phone Number (10 digits) <span className="text-rose-400">*</span>
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              required
              autoComplete="tel"
              maxLength={10}
              value={formData.phone}
              onChange={handleChange}
              placeholder="9876543210"
              aria-invalid={fieldErrors.phone ? 'true' : 'false'}
              aria-describedby={fieldErrors.phone ? 'phone-error' : undefined}
              className={`w-full rounded-xl border px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340] ${
                fieldErrors.phone ? 'border-rose-400' : 'border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60'
              }`}
            />
            {fieldErrors.phone && (
              <p id="phone-error" role="alert" className="mt-1.5 text-xs text-rose-300">
                {fieldErrors.phone}
              </p>
            )}
          </div>
        </div>

        {/* Institution / Organisation (Optional) */}
        <div>
          <label
            htmlFor="institution"
            className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
          >
            Institution / Organisation <span className="text-xs text-[#AE9ABB]/60">(Optional)</span>
          </label>
          <input
            id="institution"
            name="institution"
            type="text"
            value={formData.institution}
            onChange={handleChange}
            placeholder="University, Biotechnology Institute or Laboratory name"
            className="w-full rounded-xl border border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60 px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340]"
          />
        </div>

        {/* Subject */}
        <div>
          <label
            htmlFor="subject"
            className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
          >
            Subject <span className="text-rose-400">*</span>
          </label>
          <input
            id="subject"
            name="subject"
            type="text"
            required
            value={formData.subject}
            onChange={handleChange}
            placeholder="e.g. Microbial Identification Enquiry / Cryopreservation Requirement"
            aria-invalid={fieldErrors.subject ? 'true' : 'false'}
            aria-describedby={fieldErrors.subject ? 'subject-error' : undefined}
            className={`w-full rounded-xl border px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340] ${
              fieldErrors.subject ? 'border-rose-400' : 'border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60'
            }`}
          />
          {fieldErrors.subject && (
            <p id="subject-error" role="alert" className="mt-1.5 text-xs text-rose-300">
              {fieldErrors.subject}
            </p>
          )}
        </div>

        {/* Message */}
        <div>
          <label
            htmlFor="message"
            className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2"
          >
            Message <span className="text-rose-400">*</span>
          </label>
          <textarea
            id="message"
            name="message"
            required
            rows={5}
            maxLength={5000}
            value={formData.message}
            onChange={handleChange}
            placeholder="Please detail your scientific enquiry, microbial strain specifications, project objectives or preservation scope..."
            aria-invalid={fieldErrors.message ? 'true' : 'false'}
            aria-describedby={fieldErrors.message ? 'message-error' : undefined}
            className={`w-full rounded-xl border px-4 py-3 text-sm text-[#F5F2F8] bg-[#060409]/60 placeholder-[#F5F2F8]/30 transition focus:outline-none focus:ring-2 focus:ring-[#768340] resize-y ${
              fieldErrors.message ? 'border-rose-400' : 'border-[#AE9ABB]/30 hover:border-[#AE9ABB]/60'
            }`}
          />
          {fieldErrors.message && (
            <p id="message-error" role="alert" className="mt-1.5 text-xs text-rose-300">
              {fieldErrors.message}
            </p>
          )}
        </div>

        {/* Submit Button */}
        <div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#768340] px-8 py-3.5 text-sm font-bold text-[#060409] transition hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
          >
            {isSubmitting ? (
              <>
                <svg
                  className="animate-spin -ml-1 mr-2 h-4 w-4 text-[#060409]"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                <span>Submitting Enquiry...</span>
              </>
            ) : (
              <>
                <span>Submit Enquiry</span>
                <span aria-hidden="true">&rarr;</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
