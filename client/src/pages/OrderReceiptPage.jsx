import { useCallback, useEffect, useState, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import { downloadBookingQuotationPdf, fetchBookingReceipt } from '../services/bookingsApi.js';
import {
  extractAndSanitizeReceiptToken,
  removeTabReceiptToken,
} from '../utils/receiptUrlHelper.js';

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

export default function OrderReceiptPage() {
  const { bookingId } = useParams();
  const [token, setToken] = useState(() => extractAndSanitizeReceiptToken({ bookingId }));

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [receiptData, setReceiptData] = useState(null);
  const [copied, setCopied] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  useEffect(() => {
    setToken(extractAndSanitizeReceiptToken({ bookingId }));
  }, [bookingId]);

  const loadReceipt = useCallback(
    async (signal) => {
      if (!bookingId || !token) {
        setLoading(false);
        setErrorMessage(
          'This receipt link is missing a valid access token. Please use the complete receipt URL provided after booking.',
        );
        return;
      }

      setLoading(true);
      setErrorMessage('');
      try {
        const data = await fetchBookingReceipt(bookingId, token, { signal });
        setReceiptData(data);
      } catch (error) {
        if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
        const status = error?.response?.status;
        if (status === 401 || status === 404) {
          removeTabReceiptToken(bookingId);
        }
        setErrorMessage(
          error?.response?.data?.error?.message ||
            'Receipt not found or access token is invalid or expired.',
        );
      } finally {
        setLoading(false);
      }
    },
    [bookingId, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadReceipt(controller.signal);
    return () => controller.abort();
  }, [loadReceipt]);

  const handleCopyReference = async () => {
    const refText = receiptData?.booking?.bookingId;
    if (!refText) return;
    try {
      await navigator.clipboard.writeText(refText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!bookingId || !token || pdfDownloading) return;
    setPdfDownloading(true);
    setPdfError('');
    try {
      await downloadBookingQuotationPdf(bookingId, token);
    } catch {
      setPdfError('Unable to download quotation PDF right now. Please try again.');
    } finally {
      setPdfDownloading(false);
    }
  };

  const booking = receiptData?.booking;
  const whatsapp = receiptData?.whatsapp;
  // Generate WhatsApp URL with prefilled message containing booking details
  const whatsappUrl = useMemo(() => {
    if (!booking) return null;
    const lines = [];
    lines.push(`Booking Reference: ${booking.bookingId}`);
    if (booking.customerName) lines.push(`Name: ${booking.customerName}`);
    // Services list
    lines.push('Services:');
    if (Array.isArray(booking.services) && booking.services.length > 0) {
      booking.services.forEach((svc, i) => {
        lines.push(`${i + 1}. ${svc.serviceNameSnapshot || svc.serviceName || 'Service'} - Quantity: ${svc.quantity}`);
      });
    } else if (booking.serviceName) {
      lines.push(`1. ${booking.serviceName} - Quantity: ${booking.quantity}`);
    }
    const message = lines.join('\n');
    return `https://wa.me/919180251502?text=${encodeURIComponent(message)}`;
  }, [booking]);
  return (
    <div className="min-h-screen bg-[#FFFCF8] text-[#513758] overflow-x-clip">
      <div className="no-print">
        <HomeHeader />
      </div>

      {/* Header Banner */}
      <section className="relative bg-[#060409] pt-28 pb-10 sm:pt-32 sm:pb-12 border-b border-[#AE9ABB]/20">
        <div className="w-[min(100%-2rem,920px)] mx-auto">
          <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#AE9ABB] mb-3">
            BIOVAULT / Persistent Booking Receipt
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#F5F2F8] leading-[1.05]">
            {loading
              ? 'Loading Booking Receipt...'
              : errorMessage
                ? 'Receipt Unavailable'
                : 'Booking Enquiry Receipt'}
          </h1>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-12 sm:py-16 bg-[#060409]">
        <div className="w-[min(100%-2rem,920px)] mx-auto">
          {loading && (
            <div
              className="rounded-2xl border border-[#AE9ABB]/20 bg-[#513758]/20 p-10 text-center"
              aria-busy="true"
            >
              <p className="text-sm text-[#AE9ABB]">
                Verifying secure receipt access token...
              </p>
            </div>
          )}

          {!loading && errorMessage && (
            <div
              role="alert"
              className="rounded-2xl border border-[#EF5373]/40 bg-[#513758]/25 p-8 sm:p-10 text-center max-w-2xl mx-auto"
            >
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8] mb-3">
                Unable to Display Receipt
              </h2>
              <p className="text-sm text-[#F5F2F8]/85 mb-6 leading-relaxed">
                {errorMessage}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  to="/"
                  className="rounded-full border border-[#AE9ABB]/45 px-5 py-2.5 text-xs font-semibold text-[#F5F2F8] hover:bg-[#F5F2F8]/10 no-underline"
                >
                  Return to Home
                </Link>
                <Link
                  to="/order"
                  className="rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-white hover:brightness-110 no-underline"
                >
                  Submit Another Enquiry
                </Link>
              </div>
            </div>
          )}

          {!loading && !errorMessage && booking && (
            <div className="bv-receipt-card rounded-2xl border border-[#768340]/60 bg-[#513758]/30 p-6 sm:p-10 shadow-xl">
              {/* Top Bar */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-6 mb-6 border-b border-[#AE9ABB]/20">
                <div>
                  <span className="inline-block rounded-full bg-[#768340] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white mb-2">
                    Booking Successfully Submitted
                  </span>
                  <h2 className="font-serif text-3xl font-semibold text-[#F5F2F8]">
                    Reference: {booking.bookingId}
                  </h2>
                </div>
                <span className="rounded-full border border-[#AE9ABB]/40 bg-[#5A3798]/40 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#F5F2F8]">
                  Status: Pending Review
                </span>
              </div>

              {/* Details Grid */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-8 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Booking Reference
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">{booking.bookingId}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Customer Name
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">{booking.customerName}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Sample Type
                  </dt>
                  <dd className="font-semibold text-[#F5F2F8]">{booking.sampleType}</dd>
                </div>
                {(!Array.isArray(booking.services) || booking.services.length === 0) && (
                  <>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                        Selected Service
                      </dt>
                      <dd className="font-semibold text-[#F5F2F8]">{booking.serviceName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                        Quantity
                      </dt>
                      <dd className="font-semibold text-[#F5F2F8]">{booking.quantity}</dd>
                    </div>
                  </>
                )}
                {booking.preferredDate && (
                  <div>
                    <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                      Preferred Date (Requested)
                    </dt>
                    <dd className="font-semibold text-[#F5F2F8]">{booking.preferredDate}</dd>
                  </div>
                )}
                {booking.location && (
                  <div>
                    <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                      Location
                    </dt>
                    <dd className="font-semibold text-[#F5F2F8]">{booking.location}</dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] mb-1">
                    Email Notification Status
                  </dt>
                  <dd className="text-[#F5F2F8]/90">
                    {formatEmailStatusLabel(
                      booking.emailNotificationStatus,
                      booking.emailConsent,
                    )}
                  </dd>
                </div>
              </dl>

              {/* Multi-Service Quotation Summary */}
              {Array.isArray(booking.services) && booking.services.length > 0 && (() => {
                const priced = booking.services.filter((s) => s.priceStatus !== 'quote_only');
                const hasQuoteOnly = booking.services.some((s) => s.priceStatus === 'quote_only');
                const allQuoteOnly = priced.length === 0;
                const subtotal = priced.reduce((sum, s) => sum + (Number(s.lineTotal) || 0), 0);
                return (
                  <div className="mb-8 rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/50 overflow-hidden">
                    <div className="hidden sm:grid grid-cols-[1fr_auto_auto_auto] gap-3 px-4 py-2.5 border-b border-[#AE9ABB]/15 text-[10px] font-bold uppercase tracking-[0.14em] text-[#AE9ABB]">
                      <span>Service</span>
                      <span className="w-16 text-center">Qty</span>
                      <span className="w-28 text-right">Unit Price</span>
                      <span className="w-28 text-right">Amount</span>
                    </div>
                    {booking.services.map((svc, idx) => (
                      <div
                        key={`${svc.serviceSlug}-${idx}`}
                        className={`flex flex-col sm:grid sm:grid-cols-[1fr_auto_auto_auto] sm:items-center gap-2 sm:gap-3 px-4 py-3 text-sm text-[#F5F2F8]${idx < booking.services.length - 1 ? ' border-b border-[#AE9ABB]/10' : ''}`}
                      >
                        <span className="font-medium break-words">{svc.serviceNameSnapshot}</span>
                        <span className="sm:w-16 sm:text-center text-xs sm:text-sm text-[#AE9ABB]">
                          <span className="sm:hidden">Qty: </span>{svc.quantity}
                        </span>
                        <span className="sm:w-28 sm:text-right text-xs sm:text-sm text-[#AE9ABB]">
                          {svc.priceStatus === 'quote_only'
                            ? 'Price on Request'
                            : `₹${Number(svc.unitPriceSnapshot || 0).toLocaleString('en-IN')}`}
                        </span>
                        <span className="sm:w-28 sm:text-right font-semibold">
                          {svc.priceStatus === 'quote_only'
                            ? '—'
                            : `₹${Number(svc.lineTotal || 0).toLocaleString('en-IN')}`}
                        </span>
                      </div>
                    ))}
                    <div className="border-t border-[#AE9ABB]/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      {allQuoteOnly ? (
                        <p className="text-xs sm:text-sm font-semibold text-[#AE9ABB]">
                          Final quotation amount:{' '}
                          <span className="text-[#F5F2F8]">Pending BIOVAULT confirmation</span>
                        </p>
                      ) : (
                        <>
                          <span className="text-xs uppercase tracking-[0.14em] text-[#AE9ABB] font-bold">
                            {hasQuoteOnly ? 'Estimated Subtotal (Priced Services, INR)' : 'Estimated Total (INR)'}
                          </span>
                          <span className="text-base font-bold text-[#F5F2F8]">
                            ₹{subtotal.toLocaleString('en-IN')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Important Notice */}
              <div className="rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/50 p-4 mb-6 text-xs text-[#F5F2F8]/80 leading-relaxed">
                <strong className="text-[#AE9ABB]">Important Notice:</strong> This booking
                receipt confirms that your enquiry has been saved in the BIOVAULT database.
                Submitting an enquiry does not confirm service availability, pricing, or
                preferred dates. Keep this secure receipt link or reference{' '}
                <strong className="text-[#F5F2F8]">{booking.bookingId}</strong> for your records.
              </div>

              {/* Conditional WhatsApp Click-to-Chat */}
              {whatsapp?.available && whatsappUrl ? (
                <div className="no-print mb-6 rounded-xl border border-[#768340]/50 bg-[#768340]/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-xs text-[#F5F2F8]/90 leading-relaxed">
                    You consented to WhatsApp follow-up. Click below to open WhatsApp with your
                    booking reference prefilled (you will manually press Send inside WhatsApp).
                  </p>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center justify-center rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-white hover:brightness-110 transition no-underline"
                  >
                    Continue with WhatsApp ↗
                  </a>
                </div>
              ) : (
                whatsapp?.status === 'not_configured' && (
                  <p className="no-print mb-6 text-xs text-[#AE9ABB]/80">
                    WhatsApp follow-up contact is currently unavailable while official business
                    contact details are being finalised.
                  </p>
                )
              )}

              {pdfError && (
                <p role="alert" className="no-print mb-3 text-xs text-[#EF5373]">
                  {pdfError}
                </p>
              )}

              {/* Action Buttons */}
              <div className="no-print flex flex-wrap gap-3 pt-4 border-t border-[#AE9ABB]/20">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={pdfDownloading}
                  className="rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-white hover:brightness-110 transition disabled:opacity-60"
                >
                  {pdfDownloading ? 'Generating Quotation PDF...' : 'Download Quotation PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyReference}
                  className="rounded-full border border-[#AE9ABB]/45 px-5 py-2.5 text-xs font-semibold text-[#F5F2F8] hover:bg-[#F5F2F8]/10 transition"
                >
                  {copied ? 'Reference Copied ✓' : 'Copy Booking Reference'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="rounded-full bg-[#5A3798] px-5 py-2.5 text-xs font-bold text-[#F5F2F8] hover:brightness-110 transition"
                >
                  Print / Save Receipt as PDF
                </button>
                <Link
                  to="/"
                  className="inline-flex items-center rounded-full border border-[#AE9ABB]/45 px-5 py-2.5 text-xs font-semibold text-[#F5F2F8] hover:bg-[#F5F2F8]/10 transition no-underline"
                >
                  Return to Home
                </Link>
                <Link
                  to="/order"
                  className="inline-flex items-center rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-white hover:brightness-110 transition no-underline"
                >
                  Submit Another Enquiry
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="no-print">
        <Footer />
      </div>
    </div>
  );
}
