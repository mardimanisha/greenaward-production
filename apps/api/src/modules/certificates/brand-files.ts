import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MailAttachment } from '../../mail/mail.types';

/*
 * The Green Award logo (and, for an Inland vessel, its level seal) that the client may use while the certificate is
 * valid. They go with the certificate email so the Certification Department no longer sends them by hand.
 * The files are in apps/api/assets/brand (PNG made from apps/web/public/brand at print size; the logo also as SVG).
 * The API runs with apps/api as its folder (Dockerfile WORKDIR, npm scripts), so they are found from there.
 */
const DIR = [join(process.cwd(), 'assets', 'brand'), join(__dirname, '..', 'assets', 'brand'), join(__dirname, '..', '..', '..', 'assets', 'brand')]
  .find((d) => existsSync(join(d, 'green-award-logo.png')));

const SEAL: Record<string, string> = { Bronze: 'seal-bronze', Silver: 'seal-silver', Gold: 'seal-gold' };
const PLATINUM: Record<string, string> = { Propulsion: 'seal-platinum-propulsion', Operations: 'seal-platinum-operations' };

/** A brand file for drawing in a PDF, read once; undefined when it is not there. */
const read = new Map<string, Buffer | undefined>();
export function brandFile(name: string): Buffer | undefined {
  if (!read.has(name)) {
    let data: Buffer | undefined;
    try { if (DIR) data = readFileSync(join(DIR, name)); } catch { /* not added yet */ }
    read.set(name, data);
  }
  return read.get(name);
}

function file(name: string, as: string, contentType: string): MailAttachment[] {
  if (!DIR) return [];
  try {
    return [{ filename: as, content: readFileSync(join(DIR, name)), contentType }];
  } catch {
    return []; // a missing logo never stops a certificate from being sent
  }
}

/**
 * The logo files for one certificate: always the Green Award logo (PNG and SVG); for an Inland vessel certificate
 * also the seal of its level and of each Platinum label. An office or Seagoing certificate gets the logo only.
 */
export function logoFiles(c: { scheme: 'sea' | 'inland'; scope: string; level?: string | null; platinum?: readonly string[] | null }): MailAttachment[] {
  const out = [...file('green-award-logo.png', 'Green-Award-logo.png', 'image/png'), ...file('green-award-logo.svg', 'Green-Award-logo.svg', 'image/svg+xml')];
  if (c.scheme === 'inland' && c.scope !== 'office') {
    const seal = c.level ? SEAL[c.level] : undefined;
    if (seal) out.push(...file(`${seal}.png`, `Green-Award-${c.level}-seal.png`, 'image/png'));
    for (const p of c.platinum ?? []) if (PLATINUM[p]) out.push(...file(`${PLATINUM[p]}.png`, `Green-Award-Platinum-${p}-seal.png`, 'image/png'));
  }
  return out;
}
