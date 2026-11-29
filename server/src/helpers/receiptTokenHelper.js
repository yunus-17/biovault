import Booking from '../models/Booking.js';
import { verifyTokenHash } from '../utils/tokenUtils.js'; // we will create this small util
import { sanitizeString } from '../utils/sanitize.js';
import { isDatabaseConnected } from '../config/db.js';

/**
 * Validate receipt token (bookingId + token) from request.
 * Returns { booking, error } where error is {status, message} or null.
 */
export async function verifyReceiptToken(request) {
  if (!isDatabaseConnected()) {
    return { booking: null, error: { status: 503, message: 'Database connection is currently unavailable. Please try again shortly.' } };
  }

  const bookingId = sanitizeString(request.params.bookingId, 60).toUpperCase();
  const rawToken = sanitizeString(request.query.token, 256) || sanitizeString(request.get('x-receipt-token'), 256);

  if (!bookingId || !rawToken) {
    return { booking: null, error: { status: 401, message: 'Valid booking reference and receipt access token are required.' } };
  }

  const booking = await Booking.findOne({ bookingId }).select('+receiptTokenHash').lean();
  const isExpired = booking?.receiptTokenExpiresAt && new Date(booking.receiptTokenExpiresAt).getTime() < Date.now();

  if (!booking || isExpired || !verifyTokenHash(rawToken, booking.receiptTokenHash)) {
    return { booking: null, error: { status: 404, message: 'Receipt not found or access token is invalid or expired.' } };
  }

  return { booking, error: null };
}
