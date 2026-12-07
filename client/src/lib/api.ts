const API_BASE = import.meta.env.VITE_API_URL || '/api';

const TOKEN_KEY = 'schoolflow_token';
const YEAR_KEY = 'schoolflow_active_year_id';
const IMPERSONATE_SCHOOL_KEY = 'schoolflow_impersonate_school_id';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getStoredAcademicYearId(): string | null {
  return localStorage.getItem(YEAR_KEY);
}

export function setStoredAcademicYearId(yearId: string | null): void {
  if (yearId) localStorage.setItem(YEAR_KEY, yearId);
  else localStorage.removeItem(YEAR_KEY);
}

export function getImpersonateSchoolId(): string | null {
  return localStorage.getItem(IMPERSONATE_SCHOOL_KEY);
}

export function setImpersonateSchoolId(schoolId: string | null): void {
  if (schoolId) localStorage.setItem(IMPERSONATE_SCHOOL_KEY, schoolId);
  else localStorage.removeItem(IMPERSONATE_SCHOOL_KEY);
}

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const yearId = getStoredAcademicYearId();
  const impersonateSchoolId = getImpersonateSchoolId();

  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (yearId) headers.set('X-Academic-Year-Id', yearId);
  if (impersonateSchoolId) headers.set('X-Impersonate-School-Id', impersonateSchoolId);

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let parsed: unknown = undefined;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    let msg =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : `Request failed (${res.status})`;
    if (
      msg === 'Validation failed' &&
      parsed &&
      typeof parsed === 'object' &&
      'details' in parsed &&
      Array.isArray((parsed as { details: unknown }).details)
    ) {
      const detailMsgs = (parsed as { details: Array<{ path?: string; message?: string }> }).details
        .map((d) => (d.path ? `${d.path.replace(/_/g, ' ')}: ${d.message}` : d.message))
        .filter(Boolean);
      if (detailMsgs.length > 0) msg = detailMsgs.join('; ');
    }
    throw new ApiError(msg, res.status, parsed);
  }

  return parsed as T;
}

export function buildDownloadUrl(path: string): string {
  const token = getAuthToken();
  const yearId = getStoredAcademicYearId();
  const sep = path.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (yearId) params.set('academic_year_id', yearId);
  return `${API_BASE}${path}${sep}${params.toString()}`;
}
