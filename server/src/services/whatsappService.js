import { env } from '../config/env.js';

/**
 * Builds a free WhatsApp click-to-chat URL ONLY when an official business number
 * is configured via BIOVAULT_WHATSAPP_NUMBER. Never includes sensitive sample details.
 */
export function buildWhatsAppClickToChat(booking) {
  if (!env.whatsappNumber) {
    return {
      available: false,
      status: 'not_configured',
      url: null,
    };
  }

  if (!booking.whatsappConsent) {
    return {
      available: false,
      status: 'skipped',
      url: null,
    };
  }

  const message = `Hello BIOVAULT, I have submitted a service booking enquiry. My booking reference is ${booking.bookingId}. I would like to discuss the next steps.`;
  const url = `https://wa.me/${env.whatsappNumber}?text=${encodeURIComponent(message)}`;

  return {
    available: true,
    status: 'pending',
    url,
  };
}
