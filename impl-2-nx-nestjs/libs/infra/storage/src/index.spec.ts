import { beforeAll, describe, expect, it } from 'vitest';
import { createStorage, storageConfigFromEnv } from './index.ts';

// Integration test against the compose S3 emulator (`pnpm infra:up`). Skipped when it is not running.
const config = storageConfigFromEnv();
const up = await fetch(config.endpoint).then(
  () => true,
  () => false,
);

describe.runIf(up)('storage (S3 API)', () => {
  const storage = createStorage({
    ...config,
    bucket: `test-${crypto.randomUUID().slice(0, 8)}`,
  });
  const key = `receipts/${crypto.randomUUID()}.bin`;
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);

  beforeAll(() => storage.ensureBucket());

  it('accepts a browser-style presigned PUT, then reports size and type', async () => {
    const { url, headers } = await storage.presignUpload(key, {
      contentType: 'image/jpeg',
      sizeBytes: bytes.length,
    });
    const res = await fetch(url, { method: 'PUT', headers, body: bytes });
    expect(res.status).toBe(200);
    expect(await storage.head(key)).toEqual({
      sizeBytes: bytes.length,
      contentType: 'image/jpeg',
    });
  });

  it('answers a CORS preflight from the web origin', async () => {
    const { url } = await storage.presignUpload(`${key}.cors`, {
      contentType: 'image/jpeg',
      sizeBytes: 1,
    });
    const res = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        origin: 'http://localhost:4200',
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(res.status).toBeLessThan(300);
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy();
  });

  it('rejects a body of another size or type than was signed', async () => {
    const wrongSize = await storage.presignUpload(`${key}.size`, {
      contentType: 'image/jpeg',
      sizeBytes: 3,
    });
    expect(
      (
        await fetch(wrongSize.url, {
          method: 'PUT',
          headers: wrongSize.headers,
          body: bytes,
        })
      ).ok,
    ).toBe(false);
    const wrongType = await storage.presignUpload(`${key}.type`, {
      contentType: 'image/jpeg',
      sizeBytes: bytes.length,
    });
    expect(
      (
        await fetch(wrongType.url, {
          method: 'PUT',
          headers: { 'content-type': 'text/html' },
          body: bytes,
        })
      ).ok,
    ).toBe(false);
    expect(await storage.head(`${key}.size`)).toBeNull();
  });

  it('reads the first bytes, and serves downloads under the given file name', async () => {
    expect([...(await storage.readHead(key, 4))]).toEqual([
      0xff, 0xd8, 0xff, 0xe0,
    ]);
    const url = await storage.presignDownload(key, {
      fileName: 'lunch "receipt".jpg',
    });
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expect(res.headers.get('content-disposition')).toContain(
      'lunch _receipt_.jpg',
    );
  });

  it('treats a missing object as null, and remove is idempotent', async () => {
    expect(await storage.head('nope/none')).toBeNull();
    await storage.remove(key);
    await storage.remove(key);
    expect(await storage.head(key)).toBeNull();
  });
});
