import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { generateCsrfToken } from '../middleware/csrfProtection.js';
import AdminUser from '../models/AdminUser.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';

/**
 * Safely parse connect-mongo session JSON and return matching session IDs
 * belonging to the given adminId, excluding the current session ID.
 */
async function inspectAdminSessions(adminId, currentSessionId) {
  const db = mongoose.connection.db;
  if (!db) {
    return { activeCount: 1, otherSessionIds: [] };
  }

  const now = new Date();
  const docs = await db
    .collection('admin_sessions')
    .find({ expires: { $gt: now } }, { projection: { _id: 1, session: 1 } })
    .toArray();

  const targetAdminId = String(adminId);
  const otherSessionIds = [];
  let activeCount = 0;

  for (const doc of docs) {
    let parsed = null;
    if (typeof doc.session === 'string') {
      try {
        parsed = JSON.parse(doc.session);
      } catch {
        continue;
      }
    } else if (doc.session && typeof doc.session === 'object') {
      parsed = doc.session;
    }

    if (parsed && String(parsed.adminId) === targetAdminId) {
      activeCount += 1;
      if (String(doc._id) !== String(currentSessionId)) {
        otherSessionIds.push(doc._id);
      }
    }
  }

  return { activeCount: Math.max(1, activeCount), otherSessionIds };
}

/**
 * GET /api/admin/settings
 * Return current admin profile, active session metadata, and safe non-secret config.
 */
export async function getAdminSettings(request, response, next) {
  try {
    const admin = await AdminUser.findById(request.admin.id).lean();
    if (!admin || !admin.isActive) {
      return response.status(401).json({
        error: {
          message: 'Admin account is inactive or not found.',
          code: 'UNAUTHORIZED',
        },
      });
    }

    const { activeCount, otherSessionIds } = await inspectAdminSessions(
      admin._id,
      request.sessionID,
    );

    return response.status(200).json({
      profile: {
        id: admin._id,
        username: admin.username,
        role: admin.role,
        isActive: admin.isActive,
        lastLoginAt: admin.lastLoginAt,
        lastLoginIp: admin.lastLoginIp,
        createdAt: admin.createdAt,
      },
      session: {
        activeSessionCount: activeCount,
        otherSessionCount: otherSessionIds.length,
        expiresAt: request.session?.cookie?.expires || null,
      },
      system: {
        environment: env.nodeEnv,
        galleryStorageProvider: env.galleryStorageProvider,
        auditRetentionPolicy: 'retain_minimum_365_days_no_ttl',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/settings/password
 * Verify current password, update password hash, revoke other sessions,
 * and regenerate current session + CSRF token.
 */
export async function changeAdminPassword(request, response, next) {
  try {
    const { currentPassword, newPassword, confirmPassword } = request.body || {};

    if (!currentPassword || typeof currentPassword !== 'string') {
      return response.status(400).json({
        error: {
          message: 'Current password is required.',
          code: 'CURRENT_PASSWORD_REQUIRED',
        },
      });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
      return response.status(400).json({
        error: {
          message: 'New password must be between 8 and 128 characters.',
          code: 'INVALID_NEW_PASSWORD',
        },
      });
    }

    if (newPassword !== confirmPassword) {
      return response.status(400).json({
        error: {
          message: 'New password and confirmation do not match.',
          code: 'PASSWORD_MISMATCH',
        },
      });
    }

    if (newPassword === currentPassword) {
      return response.status(400).json({
        error: {
          message: 'New password must be different from your current password.',
          code: 'PASSWORD_UNCHANGED',
        },
      });
    }

    const admin = await AdminUser.findById(request.admin.id).select('+passwordHash');
    if (!admin || !admin.isActive) {
      return response.status(401).json({
        error: {
          message: 'Admin account not found or inactive.',
          code: 'UNAUTHORIZED',
        },
      });
    }

    const isCurrentValid = await admin.verifyPassword(currentPassword);
    if (!isCurrentValid) {
      return response.status(401).json({
        error: {
          message: 'Current password is incorrect.',
          code: 'INVALID_CURRENT_PASSWORD',
        },
      });
    }

    admin.passwordHash = await AdminUser.hashPassword(newPassword);
    await admin.save();

    // Revoke all other sessions belonging to this admin
    const { otherSessionIds } = await inspectAdminSessions(admin._id, request.sessionID);
    let revokedOtherSessions = 0;
    if (otherSessionIds.length > 0 && mongoose.connection.db) {
      const delResult = await mongoose.connection.db
        .collection('admin_sessions')
        .deleteMany({ _id: { $in: otherSessionIds } });
      revokedOtherSessions = delResult.deletedCount || 0;
    }

    // Regenerate current session and rotate CSRF token
    request.session.regenerate(async (regenErr) => {
      if (regenErr) {
        return next(regenErr);
      }

      const freshCsrfToken = generateCsrfToken();
      request.session.adminId = admin._id.toString();
      request.session.adminUsername = admin.username;
      request.session.adminRole = admin.role;
      request.session.csrfToken = freshCsrfToken;

      await recordAuditEvent({
        request,
        adminId: admin._id,
        adminUsername: admin.username,
        action: 'SETTINGS_PASSWORD_CHANGED',
        resourceType: 'settings',
        resourceId: admin._id.toString(),
        summary: `Admin "${admin.username}" changed password and rotated session.`,
        metadata: { revokedSessionCount: revokedOtherSessions },
        success: true,
      });

      return response.status(200).json({
        message: 'Password updated successfully.',
        csrfToken: freshCsrfToken,
        revokedOtherSessions,
      });
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/settings/sessions/revoke-others
 * Destroy all other active sessions for this admin while preserving the current session.
 */
export async function revokeOtherAdminSessions(request, response, next) {
  try {
    const { otherSessionIds } = await inspectAdminSessions(
      request.admin.id,
      request.sessionID,
    );

    let revokedCount = 0;
    if (otherSessionIds.length > 0 && mongoose.connection.db) {
      const result = await mongoose.connection.db
        .collection('admin_sessions')
        .deleteMany({ _id: { $in: otherSessionIds } });
      revokedCount = result.deletedCount || 0;
    }

    await recordAuditEvent({
      request,
      action: 'SETTINGS_SESSIONS_REVOKED',
      resourceType: 'settings',
      resourceId: String(request.admin.id),
      summary: `Revoked ${revokedCount} other active session(s) for "${request.admin.username}".`,
      metadata: { revokedSessionCount: revokedCount },
      success: true,
    });

    return response.status(200).json({
      message:
        revokedCount > 0
          ? `Signed out ${revokedCount} other active session(s).`
          : 'No other active sessions were found.',
      revokedCount,
    });
  } catch (error) {
    next(error);
  }
}
