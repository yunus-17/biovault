import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createBooking, downloadBookingQuotationPdf, getBookingReceipt } from '../controllers/booking.controller.js';

const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      message: 'Too many booking requests from this IP. Please try again in a few minutes.',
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
      message: 'Too many receipt lookup requests. Please try again shortly.',
    },
  },
});

const bookingRouter = Router();

// Public booking submission & token-protected receipt retrieval only (no public list/edit/delete)
bookingRouter.post('/', bookingLimiter, createBooking);
bookingRouter.get('/:bookingId/receipt', receiptLimiter, getBookingReceipt);
bookingRouter.get('/:bookingId/quotation-pdf', receiptLimiter, downloadBookingQuotationPdf);

export default bookingRouter;
