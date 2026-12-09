export function notFoundHandler(request, _response, next) {
  const error = new Error(`Route not found: ${request.method} ${request.originalUrl}`);
  error.status = 404;
  next(error);
}

export function errorHandler(error, _request, response, _next) {
  const status = Number.isInteger(error.status) ? error.status : 500;

  if (status >= 500) {
    console.error(error);
  }

  response.status(status).json({
    error: {
      ...(error.code && status < 500 ? { code: error.code } : {}),
      message: status >= 500 ? 'An unexpected server error occurred.' : error.message,
    },
  });
}
