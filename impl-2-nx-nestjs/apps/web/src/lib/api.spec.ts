import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, isStatus } from './api';
import { meQuery } from './queries';

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(body === null ? null : JSON.stringify(body), { status }),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

describe('api', () => {
  it('returns parsed JSON and calls the same-origin /api prefix', async () => {
    respond(200, { ok: true });
    expect(await api('/me')).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('turns the error envelope into an ApiError with code and field details', async () => {
    respond(400, {
      code: 'validation_failed',
      message: 'Request body is invalid',
      details: [{ path: 'name', message: 'too short' }],
    });
    const error = await api('/orgs', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'validation_failed',
      details: [{ path: 'name' }],
    });
    expect(isStatus(error, 400)).toBe(true);
    expect(isStatus(error, 404)).toBe(false);
  });

  it('copes with an empty 204 body', async () => {
    respond(204, null);
    expect(await api('/auth/logout', { method: 'POST' })).toBeNull();
  });
});

describe('meQuery', () => {
  it('maps 401 to "signed out" (null) but not other failures', async () => {
    respond(401, { message: 'Unauthorized' });
    expect(await meQuery.queryFn?.({} as never)).toBeNull();
    respond(500, { message: 'boom' });
    await expect(meQuery.queryFn?.({} as never)).rejects.toThrow('boom');
  });
});
