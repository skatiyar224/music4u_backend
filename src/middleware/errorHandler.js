function errorHandler(err, req, res, next) {
  const status = err.statusCode || err.status || 500;
  if (process.env.APP_DEBUG === 'true' || status >= 500) {
    console.error(`[Music4U Error] ${req.method} ${req.originalUrl}:`, err);
  }
  return res.status(status).json({
    success: false,
    message: err.message || 'Internal server error',
  });
}

module.exports = errorHandler;
