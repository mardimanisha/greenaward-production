/**
 * How the question bank numbers what is added to it.
 *  - Seagoing: a section has a number, an element is numbered inside its section, a requirement inside its element:
 *    section 600, element 2, requirement 1 = "600.2.1". The same element number can be used again in another section.
 *    Elements imported from GAF's checklists keep their own code ("1200"), so the next requirement there is "1200.13".
 *  - Inland: requirements are lettered inside their section: "B10 a".
 */
import type { RequirementType } from './index';

const NUMBER = /^[1-9]\d*$/;

/** Why a new seagoing section cannot have this number, or null. Basic sections go up to 999, ranking sections start at 1000. */
export function sectionNumberError(type: RequirementType, code: string): string | null {
  if (!NUMBER.test(code)) return 'Give the new section a number, without letters or a leading zero.';
  const n = Number(code);
  if (type === 'basic' && n > 999) return 'A Basic section number is 999 or lower.';
  if (type === 'ranking' && n < 1000) return 'A Ranking section number is 1000 or higher.';
  return null;
}

/** The code of a new seagoing element: its section's code and its own number. */
export const elementCode = (section: string, number: string): string => `${section}.${number}`;
export const isElementNumber = (v: string): boolean => NUMBER.test(v);

/** The next free requirement code in a seagoing element. Inactive requirements keep theirs, so pass those codes too. */
export function nextRequirementCode(element: string, codes: string[]): string {
  const used = codes.filter((c) => c.startsWith(`${element}.`)).map((c) => parseInt(c.slice(element.length + 1), 10)).filter((n) => !Number.isNaN(n));
  return `${element}.${Math.max(0, ...used) + 1}`;
}

/** The next free requirement code in an inland section: a to z, then aa, ab … */
export function nextLetterCode(section: string, codes: string[]): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const taken = new Set(codes);
  return [...abc, ...abc.flatMap((x) => abc.map((y) => x + y))].map((l) => `${section} ${l}`).find((c) => !taken.has(c))!;
}
