import { describe, expect, it } from 'vitest';
import { validUntil } from '../src/modules/certificates/certificates.service';

const until = (scheme: 'sea' | 'inland', issued: string) => validUntil(scheme, new Date(`${issued}T00:00:00Z`)).toISOString().slice(0, 10);

describe('how long a certificate is valid', () => {
  it('inland: until the same day three years later', () => {
    expect(until('inland', '2023-12-12')).toBe('2026-12-12');
    expect(until('inland', '2024-02-29')).toBe('2027-02-28');
  });
  it('seagoing: three years less a day', () => {
    expect(until('sea', '2023-12-12')).toBe('2026-12-11');
  });
});
