/**
 * Isolated authorization integration point for future Admin module (Module F).
 * Until verified admin authentication (e.g., JWT/session + role check) is
 * implemented, all admin write endpoints remain locked with 401 Unauthorized.
 * Never add hardcoded passwords or insecure bypasses here.
 */
export function requireAdminAuth(_request, response, _next) {
  return response.status(401).json({
    error: {
      message:
        'Admin authentication is required. Service write operations are disabled until the Admin authentication module is configured.',
    },
  });
}
