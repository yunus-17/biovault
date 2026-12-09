import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { listOutboxJobs, retryOutboxJob } from '../controllers/adminOutbox.controller.js';

const adminOutboxReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many outbox inspection requests. Please wait a few minutes.',
    },
  },
});

const adminOutboxRetryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many manual email retry requests. Please wait before retrying again.',
    },
  },
});

const adminOutboxRouter = Router();

adminOutboxRouter.get('/', adminOutboxReadLimiter, listOutboxJobs);
adminOutboxRouter.post('/:jobId/retry', adminOutboxRetryLimiter, retryOutboxJob);

export default adminOutboxRouter;
