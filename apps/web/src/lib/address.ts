/**
 * An address is stored as one text with line breaks (certificates, invoices and the portal print it as it is).
 * The forms show it as separate boxes; these two functions go from the one to the other.
 */
export interface AddressParts { line1: string; line2: string; line3: string; postcode: string; city: string }
export const NO_ADDRESS: AddressParts = { line1: '', line2: '', line3: '', postcode: '', city: '' };

/** 3072 AP Rotterdam, 185 45 Piraeus, L-1234 Luxembourg */
const BEFORE = /^((?:[A-Z]{1,3}[- ])?\d{3,6}(?:[ -]\d{2,4})?(?: ?[A-Z]{2}(?= ))?)\s+(\D.*)$/;
/** Singapore 079903, Valletta VLT 1021, London EC3A 8EP, Houston TX 77002 */
const AFTER = /^(.*?[^\s,])[\s,]+((?:[A-Z]{2,3} )?\d{4,6}(?:-\d{3,4})?|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2})$/;
/** Countries that write the postcode after the city. */
const CITY_FIRST = /^(singapore|malta|united kingdom|uk|great britain|england|scotland|wales|ireland|united states|usa|u\.s\.a\.|canada|australia|new zealand|india|china|hong kong|taiwan|south korea|korea|thailand|indonesia)\b/i;

export function parseAddress(text: string | null | undefined, country?: string | null): AddressParts {
  let lines = (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 1) lines = lines[0].split(/,\s*/).filter(Boolean);
  if (lines.length > 2 && country && lines[lines.length - 1].toLowerCase() === country.trim().toLowerCase()) lines.pop(); // it has its own box
  if (lines.length < 2) return { ...NO_ADDRESS, line1: lines[0] ?? '' };
  const last = lines.pop()!;
  const before = BEFORE.exec(last), after = before ? null : AFTER.exec(last);
  return {
    line1: lines[0], line2: lines[1] ?? '', line3: lines.slice(2).join(', '),
    postcode: before?.[1] ?? after?.[2] ?? '', city: before?.[2] ?? after?.[1] ?? last,
  };
}

export function formatAddress(p: AddressParts, country?: string | null): string {
  const [post, city] = [p.postcode.trim(), p.city.trim()];
  const place = (CITY_FIRST.test((country ?? '').trim()) ? [city, post] : [post, city]).filter(Boolean).join(' ');
  return [p.line1.trim(), p.line2.trim(), p.line3.trim(), place].filter(Boolean).join('\n');
}
