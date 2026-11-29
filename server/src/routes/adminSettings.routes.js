import { Router } from 'express';
import {
  changeAdminPassword,
  getAdminSettings,
  revokeOtherAdminSessions,
} from '../controllers/adminSettings.controller.js';

const adminSettingsRouter = Router();

adminSettingsRouter.get('/', getAdminSettings);
adminSettingsRouter.patch('/password', changeAdminPassword);
adminSettingsRouter.post('/sessions/revoke-others', revokeOtherAdminSessions);

export default adminSettingsRouter;
