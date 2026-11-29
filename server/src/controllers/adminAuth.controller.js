import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { generateCsrfToken } from '../middleware/csrfProtection.js';
import AdminUser from '../models/AdminUser.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { sanitizeString } from '../utils/sanitize.js';

export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      message: 'Too many login attempts from this IP. Please try again after 15 minutes.',
      code: 'TOO_MANY_REQUESTS',
    },
  },
});

/**
 * Handle admin login.
 * Validates credentials, regenerates session ID to prevent session fixation,
 * and sets session data without exposing any secrets or password hashes.
 */
export async function login(request, response, next) {
  try {
    const rawUsername = request.body?.username;
    const rawPassword = request.body?.password;

    if (!rawUsername || !rawPassword || typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
      return response.status(400).json({
        error: {
          message: 'Both username and password are required.',
          code: 'MISSING_CREDENTIALS',
        },
      });
    }

    const username = sanitizeString(rawUsername, 60).toLowerCase();
    const password = rawPassword;

    if (!username || !password) {
      return response.status(400).json({
        error: {
          message: 'Username and password cannot be empty.',
          code: 'INVALID_CREDENTIALS',
        },
      });
    }

    // Explicitly query for the admin and include passwordHash (select: false in schema)
    const admin = await AdminUser.findOne({ username }).select('+passwordHash');

    if (!admin || !admin.isActive) {
      await recordAuditEvent({
        request,
        adminId: admin?._id || null,
        adminUsername: username,
        action: 'LOGIN_FAILED',
        resourceType: 'auth',
        summary: `Failed admin login attempt for username "${username}".`,
        metadata: { reason: !admin ? 'unknown_username' : 'inactive_account' },
        success: false,
      });
      return response.status(401).json({
        error: {
          message: 'Invalid username or password.',
          code: 'AUTH_FAILED',
        },
      });
    }

    const isMatch = await admin.verifyPassword(password);
    if (!isMatch) {
      await recordAuditEvent({
        request,
        adminId: admin._id,
        adminUsername: admin.username,
        action: 'LOGIN_FAILED',
        resourceType: 'auth',
        summary: `Failed admin login attempt for username "${admin.username}".`,
        metadata: { reason: 'invalid_password' },
        success: false,
      });
      return response.status(401).json({
        error: {
          message: 'Invalid username or password.',
          code: 'AUTH_FAILED',
        },
      });
    }

    // Regenerate session to prevent session fixation
    request.session.regenerate(async (err) => {
      if (err) {
        return next(err);
      }

      const csrfToken = generateCsrfToken();

      // Populate new session
      request.session.adminId = admin._id.toString();
      request.session.adminUsername = admin.username;
      request.session.adminRole = admin.role;
      request.session.csrfToken = csrfToken;

      // Update metadata
      admin.lastLoginAt = new Date();
      admin.lastLoginIp = request.ip || request.socket?.remoteAddress || '';
      try {
        await admin.save();
      } catch (saveError) {
        console.error('[auth] Failed to record admin login metadata:', saveError.message);
      }

      await recordAuditEvent({
        request,
        adminId: admin._id,
        adminUsername: admin.username,
        action: 'LOGIN',
        resourceType: 'auth',
        resourceId: admin._id.toString(),
        summary: `Admin "${admin.username}" signed in.`,
        success: true,
      });

      return response.status(200).json({
        message: 'Authentication successful.',
        csrfToken,
        admin: {
          id: admin._id,
          username: admin.username,
          role: admin.role,
          lastLoginAt: admin.lastLoginAt,
        },
      });
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Handle admin logout.
 * Destroys session and clears the session cookie.
 */
export async function logout(request, response, next) {
  try {
    if (!request.session) {
      return response.status(200).json({ message: 'Logged out successfully.' });
    }

    const actorId = request.session.adminId || null;
    const actorUsername = request.session.adminUsername || 'anonymous';

    request.session.destroy(async (err) => {
      if (err) {
        return next(err);
      }

      response.clearCookie('biovault.sid', {
        httpOnly: true,
        secure: env.cookieSecure,
        sameSite: env.cookieSameSite,
      });

      if (actorId) {
        await recordAuditEvent({
          request,
          adminId: actorId,
          adminUsername: actorUsername,
          action: 'LOGOUT',
          resourceType: 'auth',
          resourceId: String(actorId),
          summary: `Admin "${actorUsername}" signed out.`,
          success: true,
        });
      }

      return response.status(200).json({
        message: 'Logged out successfully.',
      });
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get current authenticated admin session.
 */
export async function getCurrentSession(request, response, next) {
  try {
    if (!request.session || !request.session.adminId) {
      return response.status(401).json({
        authenticated: false,
        error: {
          message: 'No active admin session found.',
          code: 'UNAUTHORIZED',
        },
      });
    }

    const admin = await AdminUser.findById(request.session.adminId);
    if (!admin || !admin.isActive) {
      request.session.destroy(() => {});
      response.clearCookie('biovault.sid');
      return response.status(401).json({
        authenticated: false,
        error: {
          message: 'Session is no longer valid or admin is deactivated.',
          code: 'UNAUTHORIZED',
        },
      });
    }

    if (!request.session.csrfToken) {
      request.session.csrfToken = generateCsrfToken();
    }

    return response.status(200).json({
      authenticated: true,
      csrfToken: request.session.csrfToken,
      admin: {
        id: admin._id,
        username: admin.username,
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
