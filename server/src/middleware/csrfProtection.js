import crypto from 'crypto';
import { env } from '../config/env.js';

/**
 * Generate a cryptographically secure pseudo-random CSRF token.
 */
export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Middleware that guards state-changing admin routes against Cross-Site Request Forgery (CSRF).
 * 
 * Defense mechanisms:
 * 1. Strict Origin & Referer verification against configured allowedOrigins for state-changing methods.
 * 2. Session-bound Anti-CSRF Token verification via 'x-csrf-token' header for authenticated mutations.
 * 3. Rejection of unverified cross-origin requests.
 */
export function csrfProtection(request, response, next) {
  const method = request.method.toUpperCase();
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];

  // Safe read-only methods do not change state
  if (safeMethods.includes(method)) {
    return next();
  }

  // 1. Strict Origin / Referer Validation
  const rawOrigin = request.headers.origin;
  let requestOrigin = rawOrigin;

  if (!requestOrigin && request.headers.referer) {
    try {
      requestOrigin = new URL(request.headers.referer).origin;
    } catch {
      requestOrigin = null;
    }
  }

  // If request has an origin and it is not in the allowed list, reject immediately
  if (requestOrigin && !env.allowedOrigins.includes(requestOrigin)) {
    return response.status(403).json({
      error: {
        message: 'Forbidden: Origin is not permitted to perform state-changing operations.',
        code: 'CSRF_ORIGIN_REJECTED',
      },
    });
  }

  // If sec-fetch-site is cross-site, reject
  const secFetchSite = request.headers['sec-fetch-site'];
  if (secFetchSite === 'cross-site' && (!requestOrigin || !env.allowedOrigins.includes(requestOrigin))) {
    return response.status(403).json({
      error: {
        message: 'Forbidden: Cross-site request rejected.',
        code: 'CSRF_CROSS_SITE_REJECTED',
      },
    });
  }

  // 2. Token Verification for Authenticated Sessions
  // For unauthenticated login endpoint, origin verification and rate limiting protect against CSRF
  const isLoginEndpoint = request.path.endsWith('/login');
  if (isLoginEndpoint) {
    return next();
  }

  // For authenticated requests (where a session exists), verify the session-bound CSRF token
  if (request.session && request.session.adminId) {
    const sessionToken = request.session.csrfToken;
    const clientToken = request.headers['x-csrf-token'] || request.body?._csrf;

    if (!sessionToken || !clientToken || clientToken !== sessionToken) {
      return response.status(403).json({
        error: {
          message: 'Security validation failed: missing or invalid CSRF token.',
          code: 'CSRF_TOKEN_MISMATCH',
        },
      });
    }
  }

  return next();
}
