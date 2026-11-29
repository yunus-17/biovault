import { Router } from 'express';
import adminRouter from './admin.routes.js';
import bookingRouter from './booking.routes.js';
import enquiryRouter from './enquiry.routes.js';
import healthRouter from './health.routes.js';
import serviceRouter from './service.routes.js';
import galleryRouter from './gallery.routes.js';

const apiRouter = Router();
export default apiRouter;

apiRouter.use('/health', healthRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/enquiries', enquiryRouter);
apiRouter.use('/services', serviceRouter);
apiRouter.use('/bookings', bookingRouter);
apiRouter.use('/gallery', galleryRouter);
