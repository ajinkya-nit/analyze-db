import ApiError from '../utils/ApiError.js';
import logger from '../config/logger.js';

export function notFoundHandler(req, res, next) {
  next(
    new ApiError(
      404,
      `Route not found: ${req.method} ${req.path}`
    )
  );
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === 'entity.parse.failed') err = new ApiError(400, 'Invalid JSON.');
  if (err.type === 'entity.too.large') err = new ApiError(413, 'Request body too large.');

  const isOperational = err instanceof ApiError;

  const statusCode =
    isOperational &&
    Number.isInteger(err.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode <= 599
      ? err.statusCode
      : 500;

  const message = isOperational
    ? err.message
    : 'Internal server error';

  const logData = {
    requestId: req.id,
    method: req.method,
    url: req.path,
    statusCode,
    errorName: err.name,
    errorCode: err.code,
  };

  if (statusCode >= 500) {
    logger.error(logData, 'API request failed');
  } else {
    logger.warn(logData, 'API request rejected');
  }

  return res.status(statusCode).json({
    success: false,
    message,
    errors: isOperational ? err.errors : [],
  });
}