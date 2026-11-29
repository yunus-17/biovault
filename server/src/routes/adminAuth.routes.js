import { Router } from 'express';
import {
  adminLoginLimiter,
  getCurrentSession,
  login,
  logout,
} from '../controllers/adminAuth.controller.js';

const adminAuthRouter = Router();

adminAuthRouter.post('/login', adminLoginLimiter, login);
adminAuthRouter.post('/logout', logout);
adminAuthRouter.get('/me', getCurrentSession);

export default adminAuthRouter;
