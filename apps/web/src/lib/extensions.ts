/**
 * Certificate extensions: a later expiry date decided by Green Award's management (until now "Extensions given to ships.xlsx"),
 * and whether Finance has invoiced each one.
 */
import { TODAY } from './format';
import { certificates, type CertEvent, type Certificate } from './operations';
import type { OpsState } from './ops-store';
import type { SchemeConfig } from './schemes';
import type { SchemeData } from './seed';
import { sampleDay } from './sample-date';

export interface Extension {
  id: string; cert: Certificate;
  from: string; to: string;
  decidedOn?: string; recordedOn: string; reason: string;
  status: NonNullable<CertEvent['billing']>['status'];
  billedOn?: string; billingNote?: string; invoice?: string;
}

/** Every extension, the ones Finance still has to check first, then the newest. */
export function extensions(S: SchemeConfig, sd: SchemeData, ops?: OpsState): Extension[] {
  const out: Extension[] = [];
  const certs = certificates(S, ops, sd);
  for (const cert of certs) {
    if (S.certs) {
      for (const e of cert.events ?? []) if (e.kind === 'Extension' && e.id && e.to) out.push({
        id: e.id, cert, from: e.from ?? cert.expires, to: e.to, decidedOn: e.decidedOn, recordedOn: e.date, reason: e.note ?? '',
        status: e.billing?.status ?? 'To check', billedOn: e.billing?.on, billingNote: e.billing?.note, invoice: e.billing?.invoice,
      });
      continue;
    }
    // Sample data: the one extension in it, and those added in the browser.
    const added = (ops?.certEvents[cert.id] ?? []).filter((e) => e.kind === 'Extension');
    const rows = added.map((e, i) => ({ id: `ext-${cert.id}-${i + 1}`, from: e.from ?? cert.expires, to: e.date, decidedOn: e.decidedOn, recordedOn: e.on ?? TODAY, reason: e.note }));
    if (cert.id === 'c3') rows.unshift({ id: 'ext-c3-0', from: cert.expires, to: sampleDay('2027-01-15'), decidedOn: sampleDay('2026-09-28'), recordedOn: sampleDay('2026-09-29'), reason: 'Renewal survey at the next port call' });
    for (const r of rows) {
      const b = ops?.extensionBilling[r.id];
      out.push({ ...r, cert, status: b?.status ?? 'To check', billedOn: b?.on, billingNote: b?.note, invoice: b?.invoice });
    }
  }
  return out.sort((a, b) => Number(b.status === 'To check') - Number(a.status === 'To check') || b.recordedOn.localeCompare(a.recordedOn) || b.to.localeCompare(a.to));
}

/** The line on the invoice, the same as the API's. */
export const extensionItem = (e: Pick<Extension, 'cert' | 'from' | 'to'>) => `${e.cert.no} · certificate extension from ${e.from} to ${e.to}`;

/** The same day some months later, or the last day of that month when it is shorter. */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
}
