/** Error envelope the API returns: `{ code, message, details? }` (Nest adds `statusCode`). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly details: { path: string; message: string }[] | undefined;

  constructor(
    status: number,
    body: {
      code?: string;
      message?: string;
      details?: ApiError['details'];
    } | null,
  ) {
    super(body?.message ?? `Request failed (${status})`);
    this.status = status;
    this.code = body?.code;
    this.details = body?.details;
  }
}

/** JSON call to the same-origin `/api`. Throws `ApiError` for any non-2xx response. */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers:
      init.body === undefined
        ? undefined
        : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  const body = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok)
    throw new ApiError(
      res.status,
      body as ConstructorParameters<typeof ApiError>[1],
    );
  return body as T;
}

export const isStatus = (e: unknown, status: number): boolean =>
  e instanceof ApiError && e.status === status;
