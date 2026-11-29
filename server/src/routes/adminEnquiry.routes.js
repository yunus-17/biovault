import { Router } from 'express';
import {
  getEnquiryById,
  listEnquiries,
  updateEnquiryNotes,
  updateEnquiryStatus,
} from '../controllers/adminEnquiry.controller.js';

const adminEnquiryRouter = Router();

// List enquiries with search, status filters, date range, pagination
adminEnquiryRouter.get('/', listEnquiries);

// Get single enquiry detail
adminEnquiryRouter.get('/:id', getEnquiryById);

// Update enquiry status
adminEnquiryRouter.patch('/:id/status', updateEnquiryStatus);

// Update internal admin notes
adminEnquiryRouter.patch('/:id/notes', updateEnquiryNotes);

export default adminEnquiryRouter;
