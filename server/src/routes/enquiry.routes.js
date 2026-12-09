import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createEnquiry } from '../controllers/enquiry.controller.js';

export const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      message: 'Too many enquiry requests from this IP. Please try again after 15 minutes.',
      code: 'TOO_MANY_REQUESTS',
    },
  },
});

const router = Router();

router.post('/', enquiryLimiter, createEnquiry);

export default router;
