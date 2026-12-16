import { describe, expect, it } from 'vitest';
import { isImo, refProblem } from '../src/modules/portal/vessel-ref';
import { withEnv } from './support/env';

describe('IMO numbers', () => {
  it('accepts any 7 digits while the check digit is off (the default)', () => {
    expect(isImo('9234567')).toBe(true); // wrong check digit
    expect(isImo('1234567')).toBe(true);
    expect(refProblem('sea', 'ship', '9234567')).toBeUndefined();
  });

  it('refuses anything but 7 digits', () => {
    for (const ref of ['923456', '92345678', '92345a7', 'IMO9234563', '']) expect(isImo(ref)).toBe(false);
    expect(refProblem('sea', 'ship', '923456')).toBe('The IMO number has 7 digits.');
  });

  it('checks the last digit with IMO_CHECK=on', () => withEnv('IMO_CHECK', 'on', () => {
    expect(isImo('9234563')).toBe(true);
    expect(isImo('9734513')).toBe(true);
    expect(isImo('9234567')).toBe(false);
    expect(refProblem('sea', 'ship', '9234567')).toMatch(/check digit/);
  }));

  it('keeps accepting any 7 digits with the old IMO_CHECK=off setting', () => withEnv('IMO_CHECK', 'off', () => {
    expect(isImo('9234567')).toBe(true);
  }));
});
