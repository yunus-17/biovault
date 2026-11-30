import { Router } from 'express';
import {
  exportBookings,
  getBookingById,
  listBookings,
  updateBookingNotes,
  updateBookingStatus,
} from '../controllers/adminBooking.controller.js';

const adminBookingRouter = Router();

// List bookings with search, status filter, date range, pagination
adminBookingRouter.get('/', listBookings);

// Export matching bookings as CSV or XLSX (must be before /:id)
adminBookingRouter.get('/export', exportBookings);

// Get single booking detail by ID or reference
adminBookingRouter.get('/:id', getBookingById);

// Update booking status
adminBookingRouter.patch('/:id/status', updateBookingStatus);

// Update internal admin notes
adminBookingRouter.patch('/:id/notes', updateBookingNotes);

export default adminBookingRouter;
