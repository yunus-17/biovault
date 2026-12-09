import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  abandonBookingEnquiry,
  createBooking,
  downloadBookingQuotationPdf,
  getBookingIdempotencyStatus,
  getBookingReceipt,
  initBookingIdempotency,
} from '../controllers/booking.controller.js';

const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many booking requests from this IP. Please try again in a few minutes.',
    },
  },
});

const initLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many submission session requests. Please try again in a few minutes.',
    },
  },
});

const idempotencyStatusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many booking status check requests. Please try again shortly.',
    },
  },
});

const abandonLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many cancellation requests. Please try again shortly.',
    },
  },
});

const receiptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many receipt lookup requests. Please try again shortly.',
    },
  },
});

const bookingRouter = Router();

// Idempotent session initialization, authorized status recovery, and safe abandonment
bookingRouter.post('/idempotency/init', initLimiter, initBookingIdempotency);
bookingRouter.get('/idempotency/:key', idempotencyStatusLimiter, getBookingIdempotencyStatus);
bookingRouter.post('/idempotency/:key/abandon', abandonLimiter, abandonBookingEnquiry);

// Public booking submission & token-protected receipt retrieval only (no public list/edit/delete)
bookingRouter.post('/', bookingLimiter, createBooking);
bookingRouter.get('/:bookingId/receipt', receiptLimiter, getBookingReceipt);
bookingRouter.get('/:bookingId/quotation-pdf', receiptLimiter, downloadBookingQuotationPdf);

export default bookingRouter;
