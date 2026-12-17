export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err)
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } })
  }
  if ([400, 413, 415].includes(err.status)) {
    return res.status(err.status).json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request or payload' } })
  }
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } })
}
