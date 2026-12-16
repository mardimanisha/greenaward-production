import { describe, expect, it } from 'vitest';
import { compact, confirmError, emailError, isCode, isPhone, isUrl, newPasswordError, passwordOk } from './validation';

describe('account form validation', () => {
  it('checks email addresses', () => {
    expect(emailError('')).toBe('Enter your email address.');
    expect(emailError('anna@')).toMatch(/like name@company.com/);
    expect(emailError(' anna.visser@greenaward.org ')).toBeUndefined();
  });

  it('enforces the password policy and lists what is missing', () => {
    expect(passwordOk('Short1!')).toBe(false);
    expect(passwordOk('Harbour-Pilot-2026')).toBe(true);
    expect(newPasswordError('harbourpilot2026')).toBe('Your password needs an uppercase letter, a symbol, like ! or #.');
  });

  it('confirms passwords match', () => {
    expect(confirmError('abc', '')).toBe('Enter your password again.');
    expect(confirmError('abc', 'abd')).toBe('The two passwords do not match.');
    expect(confirmError('abc', 'abc')).toBeUndefined();
  });

  it('accepts optional phone numbers and websites', () => {
    expect(isPhone('')).toBe(true);
    expect(isPhone('+31 10 217 0200')).toBe(true);
    expect(isPhone('call me')).toBe(false);
    expect(isUrl('')).toBe(true);
    expect(isUrl('www.example.com')).toBe(true);
    expect(isUrl('not a site')).toBe(false);
  });

  it('accepts six-digit codes only', () => {
    expect(isCode('123456')).toBe(true);
    expect(isCode('12345')).toBe(false);
    expect(isCode('12a456')).toBe(false);
  });

  it('drops empty errors', () => {
    expect(compact({ a: undefined, b: 'x' })).toEqual({ b: 'x' });
  });
});
