import { describe, expect, it } from 'vitest';
import {
  canTransition,
  checkReceiptUpload,
  formatMinor,
  parseAmountMinor,
  receiptKey,
  sniffMime,
} from './domain-expenses.ts';

describe('money', () => {
  it('converts decimal strings to minor units without floats', () => {
    expect(parseAmountMinor('23.40')).toBe(2340);
    expect(parseAmountMinor('23.4')).toBe(2340);
    expect(parseAmountMinor('23')).toBe(2300);
    expect(parseAmountMinor('0.07')).toBe(7);
    expect(parseAmountMinor('1234567.89')).toBe(123456789);
  });
  it('formats for display', () => {
    expect(formatMinor(2340, 'EUR')).toContain('23.40');
  });
});

describe('lifecycle', () => {
  it('only allows the documented transitions', () => {
    expect(canTransition('draft', 'submitted')).toBe(true);
    expect(canTransition('submitted', 'approved')).toBe(true);
    expect(canTransition('submitted', 'draft')).toBe(false);
    expect(canTransition('draft', 'approved')).toBe(false);
    expect(canTransition('reimbursed', 'draft')).toBe(false);
  });
});

describe('receipts', () => {
  it('limits type and size', () => {
    expect(
      checkReceiptUpload({ mimeType: 'image/jpeg', sizeBytes: 1000 }),
    ).toBeNull();
    expect(checkReceiptUpload({ mimeType: 'image/gif', sizeBytes: 1000 })).toBe(
      'unsupported_type',
    );
    expect(
      checkReceiptUpload({
        mimeType: 'image/png',
        sizeBytes: 10 * 1024 * 1024 + 1,
      }),
    ).toBe('too_large');
    expect(checkReceiptUpload({ mimeType: 'image/png', sizeBytes: 0 })).toBe(
      'empty',
    );
  });

  const bytes = (...v: number[]) =>
    Uint8Array.from([...v, ...new Array(16).fill(0)].slice(0, 16));
  it('recognises the four formats by their magic bytes', () => {
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(
      sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe('image/png');
    expect(sniffMime(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(
      'application/pdf',
    );
    const heic = bytes(
      0,
      0,
      0,
      0x18,
      0x66,
      0x74,
      0x79,
      0x70,
      0x68,
      0x65,
      0x69,
      0x63,
    ); // ....ftypheic
    expect(sniffMime(heic)).toBe('image/heic');
  });
  it('does not believe a renamed file', () => {
    expect(
      sniffMime(
        Uint8Array.from(Buffer.from('<html><script>alert(1)</script>')),
      ),
    ).toBeNull();
    expect(
      sniffMime(
        bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32),
      ),
    ).toBeNull(); // mp4
  });

  it('namespaces keys by org and neutralises hostile file names', () => {
    const key = receiptKey('org1', 'exp1', 'rec1', '../../etc/pass wd?.jpg');
    expect(key.startsWith('receipts/org1/exp1/rec1-')).toBe(true);
    expect(key).not.toContain('..');
    expect(key).not.toContain(' ');
  });
});
