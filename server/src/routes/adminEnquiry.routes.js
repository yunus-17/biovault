import { Router } from 'express';
import {
  exportEnquiries,
  getEnquiryById,
  listEnquiries,
  updateEnquiryNotes,
  updateEnquiryStatus,
} from '../controllers/adminEnquiry.controller.js';

const adminEnquiryRouter = Router();

// List enquiries with search, status filters, date range, pagination
adminEnquiryRouter.get('/', listEnquiries);

// Export matching enquiries as CSV or XLSX (must be before /:id)
adminEnquiryRouter.get('/export', exportEnquiries);

// Get single enquiry detail
adminEnquiryRouter.get('/:id', getEnquiryById);

// Update enquiry status
adminEnquiryRouter.patch('/:id/status', updateEnquiryStatus);

// Update internal admin notes
adminEnquiryRouter.patch('/:id/notes', updateEnquiryNotes);

export default adminEnquiryRouter;
