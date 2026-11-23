export class HttpError extends Error {
  constructor(status, message, code = 'ERROR', details = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function fail(status, message, code, details = null) {
  throw new HttpError(status, message, code, details);
}

export function notFound(message = 'Запись не найдена') {
  throw new HttpError(404, message, 'NOT_FOUND');
}

export function forbidden(message = 'Недостаточно прав') {
  throw new HttpError(403, message, 'FORBIDDEN');
}
