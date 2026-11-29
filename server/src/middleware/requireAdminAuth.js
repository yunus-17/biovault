/**
 * Middleware that guards admin routes.
 * Checks for a valid, authenticated admin session.
 */
export function requireAdminAuth(request, response, next) {
  if (!request.session || !request.session.adminId) {
    return response.status(401).json({
      error: {
        message: 'Authentication required. Please sign in to access admin resources.',
        code: 'UNAUTHORIZED',
      },
    });
  }

  // Attach session-based admin identity to request object
  request.admin = {
    id: request.session.adminId,
    username: request.session.adminUsername,
    role: request.session.adminRole,
  };

  return next();
}
