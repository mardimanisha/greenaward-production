import { describe, expect, it } from 'vitest';
import { elementCode, nextLetterCode, nextRequirementCode, sectionNumberError } from '@gaf/checklist-schema';

describe('question bank numbering', () => {
  it('keeps Basic sections at 999 or lower and Ranking sections at 1000 or higher', () => {
    expect(sectionNumberError('basic', '999')).toBeNull();
    expect(sectionNumberError('basic', '1000')).toMatch(/999 or lower/);
    expect(sectionNumberError('ranking', '1000')).toBeNull();
    expect(sectionNumberError('ranking', '999')).toMatch(/1000 or higher/);
    expect(sectionNumberError('visual', '8600')).toBeNull();
    expect(sectionNumberError('basic', '')).not.toBeNull();
    expect(sectionNumberError('basic', '0600')).not.toBeNull();
  });
  it('numbers an element inside its section, so two sections can both have element 1', () => {
    expect(elementCode('600', '1')).toBe('600.1');
    expect(elementCode('700', '1')).toBe('700.1');
  });
  it('gives the next requirement number and never one that was used', () => {
    expect(nextRequirementCode('600.2', [])).toBe('600.2.1');
    expect(nextRequirementCode('1200', ['1200.1', '1200.12', '1200.2'])).toBe('1200.13');
  });
  it('letters inland requirements and goes on after z', () => {
    expect(nextLetterCode('B10', ['B10 a', 'B10 b'])).toBe('B10 c');
    expect(nextLetterCode('B10', 'abcdefghijklmnopqrstuvwxyz'.split('').map((l) => `B10 ${l}`))).toBe('B10 aa');
  });
});
