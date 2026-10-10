import { describe, expect, it } from 'vitest';
import { createPrismaClient } from './index.ts';

describe('createPrismaClient', () => {
  it('refuses to start without a connection string', () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(() => createPrismaClient()).toThrow('DATABASE_URL is not set');
    } finally {
      if (saved !== undefined) process.env.DATABASE_URL = saved;
    }
  });

  it('builds a client without connecting', async () => {
    const client = createPrismaClient('postgresql://u:p@localhost:1/none');
    expect(typeof client.user.findMany).toBe('function');
    await client.$disconnect();
  });
});
