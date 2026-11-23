let csrfToken = null;

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export function getCsrfToken() {
  return csrfToken;
}

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parseBody(response) {
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text ? { error: { message: text } } : null;
}

export async function request(path, { method = 'GET', body, formData, signal, headers = {} } = {}) {
  const options = {
    method,
    credentials: 'include',
    signal,
    headers: { ...headers }
  };
  if (formData) {
    options.body = formData;
  } else if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    options.headers['x-csrf-token'] = csrfToken;
  }
  let response;
  try {
    response = await fetch(`/api/v1${path}`, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Нет связи с сервером. Проверьте подключение и повторите попытку.', { code: 'NETWORK_ERROR' });
  }
  const payload = await parseBody(response);
  if (!response.ok) {
    const apiError = new ApiError(payload?.error?.message || 'Не удалось выполнить запрос', {
      status: response.status,
      code: payload?.error?.code,
      details: payload?.error?.details
    });
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent('panda:unauthorized'));
    }
    if (apiError.code === 'PASSWORD_CHANGE_REQUIRED') {
      window.dispatchEvent(new CustomEvent('panda:password-required'));
    }
    throw apiError;
  }
  return payload;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, formData, options) => request(path, { ...options, method: 'POST', formData })
};

function filenameFromHeader(header, fallback) {
  if (!header) return fallback;
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return fallback;
    }
  }
  const ascii = header.match(/filename="([^"]+)"/i);
  return ascii ? ascii[1] : fallback;
}

export async function downloadFile(path, fallbackName = 'panda-report.xlsx') {
  const response = await fetch(`/api/v1${path}`, { credentials: 'include' });
  if (!response.ok) {
    const payload = await parseBody(response);
    throw new ApiError(payload?.error?.message || 'Не удалось скачать файл', {
      status: response.status,
      code: payload?.error?.code
    });
  }
  const blob = await response.blob();
  const fileName = filenameFromHeader(response.headers.get('content-disposition'), fallbackName);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return fileName;
}
