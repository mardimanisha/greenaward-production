import type { SchemeKey } from '@gaf/checklist-schema';

/**
 * IMO ship number: 7 digits, the last a check digit. Multiply the first six by 7, 6, 5, 4, 3 and 2;
 * the last digit of the sum is the check digit. Same rule as the portal's application form.
 */
/** For now any 7 digits are accepted. Set IMO_CHECK=on to check the last digit as well. */
export const imoCheckOn = () => process.env.IMO_CHECK === 'on';

export function isImo(ref: string): boolean {
  if (!/^\d{7}$/.test(ref)) return false;
  if (!imoCheckOn()) return true;
  const d = ref.split('').map(Number);
  const sum = d.slice(0, 6).reduce((s, n, i) => s + n * (7 - i), 0);
  return sum % 10 === d[6];
}

/** European vessel identification number (ENI): 8 digits. */
export const isEni = (ref: string) => /^\d{8}$/.test(ref);

/** Terminals have no IMO or ENI number; Green Award gives them a reference like TRM-0003. */
export const isTerminalRef = (ref: string) => /^[A-Z0-9][A-Z0-9-]{2,19}$/i.test(ref);

/** Why a vessel reference is not right for its workspace and programme, or undefined when it is. */
export function refProblem(scheme: SchemeKey, programme: string, ref: string): string | undefined {
  if (scheme === 'sea') {
    if (isImo(ref)) return undefined;
    return imoCheckOn() ? 'This is not a valid IMO number: 7 digits, the last one a check digit.' : 'The IMO number has 7 digits.';
  }
  if (programme === 'terminal') return isTerminalRef(ref) ? undefined : 'Enter the terminal reference: 3 to 20 letters, digits or hyphens.';
  return isEni(ref) ? undefined : 'The ENI number has 8 digits.';
}
