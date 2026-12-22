import { AppError, NotFoundError } from '../errors/index.js';

export const handleUnknownRoute = () => {
  throw new NotFoundError('Alamat API');
};

export const createErrorHandler = (logger) => (error, _req, res, _next) => {
  const isExpected = error instanceof AppError;
  const status = isExpected ? error.status : (error.status ?? 500);
  if (status >= 500) logger.error({ err: error }, 'Permintaan gagal');
  const message = status >= 500 ? 'Terjadi kesalahan di server monitor' : error.message;
  res
    .status(status)
    .json({ success: false, error: { code: isExpected ? error.code : 'REQUEST_ERROR', message } });
};
