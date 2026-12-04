import type { CreatePaymentInput, Payment, PaymentMethod, PaymentStatus } from '@workiz/shared';

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'https://server-production-a963b787.up.railway.app'
).replace(/\/$/, '');

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Totals {
  count: number;
  approvedCount: number;
  declinedCount: number;
  approvedCents: number;
  byMethod: Record<PaymentMethod, { count: number; cents: number }>;
}

export interface HomeStats {
  today: Totals;
  yesterdayApprovedCents: number;
  days: { date: string; approvedCents: number; count: number }[];
  successRate: number | null;
  averageCents: number | null;
}

export interface ReportPage {
  items: Payment[];
  total: number;
  hasMore: boolean;
  totals: Totals;
}

export interface ReportFilters {
  from?: string;
  to?: string;
  method?: PaymentMethod;
  status?: PaymentStatus;
}

/** Error with the HTTP status (0 = no network) and the server's machine-readable code. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }

  /** Safe to retry: nothing was (or will be) double-applied thanks to idempotency / GET semantics. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500 || this.code === 'request_in_progress';
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;
export const setAuthToken = (t: string | null) => {
  token = t;
};
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

async function request<T>(
  path: string,
  opts: { method?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? 'GET',
      signal: controller.signal,
      headers: {
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...opts.headers,
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    const aborted = (e as Error).name === 'AbortError';
    throw new ApiError(0, aborted ? 'timeout' : 'network', aborted ? 'The server took too long to respond.' : "Can't reach the server. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null;
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw new ApiError(res.status, json?.error?.code ?? 'unknown', json?.error?.message ?? `Request failed (${res.status})`, json?.error?.fields);
  }
  return json as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function qs(params: Record<string, string | number | undefined>): string {
  const s = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return s ? `?${s}` : '';
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request<{ user: User }>('/auth/me'),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  /**
   * Creates a payment with automatic retries. Every retry re-sends the SAME Idempotency-Key, so even if
   * the server saved the payment and only the response was lost, the customer is never charged twice.
   */
  async createPayment(
    input: CreatePaymentInput,
    idempotencyKey: string,
    onRetry?: (attempt: number) => void,
  ): Promise<{ payment: Payment; replayed: boolean }> {
    const maxAttempts = 4;
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await request<{ payment: Payment }>('/payments', {
          method: 'POST',
          body: input,
          headers: { 'Idempotency-Key': idempotencyKey },
        });
        return { payment: res.payment, replayed: attempt > 1 };
      } catch (e) {
        if (!(e instanceof ApiError) || !e.retryable || attempt >= maxAttempts) throw e;
        onRetry?.(attempt);
        await sleep(500 * 2 ** (attempt - 1) + Math.random() * 250); // exponential backoff + jitter
      }
    }
  },

  report: (f: ReportFilters, offset: number, limit = 20) =>
    request<ReportPage>(`/payments${qs({ ...f, offset, limit })}`),
  latest: (limit = 5) => request<{ items: Payment[] }>(`/payments/latest${qs({ limit })}`),
  stats: (tzOffsetMinutes: number) => request<HomeStats>(`/stats${qs({ tzOffsetMinutes, days: 7 })}`),
};
