import { Router } from 'express';
import { getAdminDashboardOverview } from '../controllers/adminDashboard.controller.js';

const adminDashboardRouter = Router();

adminDashboardRouter.get('/overview', getAdminDashboardOverview);

export default adminDashboardRouter;
