import type { Vessel } from '@gaf/checklist-schema';
import type { Company } from './api-data';
import { fmtDate, TODAY } from './format';
import { certificates, certStatus, type Certificate } from './operations';
import type { OpsState } from './ops-store';
import type { SchemeConfig } from './schemes';
import type { SchemeData } from './seed';

/** Whether a ship or company holds a certificate today. Being on the register (Active) is something else: a ship is active from its application on. */
export interface Certified { yes: boolean; label: string; tone: 'good' | 'warn' | 'neutral'; detail?: string; /** When the certificate it holds now was issued. */ issued?: string; /** When the certificate it holds now ends. */ until?: string }

const end = (c: Certificate) => c.extendedTo ?? c.expires;
const read = (list: Certificate[]): Certified | null => {
  const byDate = [...list].sort((a, b) => b.issued.localeCompare(a.issued));
  const valid = byDate.find((c) => !['Revoked', 'Expired'].includes(certStatus(c)) && c.issued <= TODAY);
  if (valid) return valid.interim
    ? { yes: true, label: 'Interim certificate', tone: 'warn', detail: `until ${fmtDate(end(valid))}`, issued: valid.issued, until: end(valid) }
    : { yes: true, label: 'Certified', tone: 'good', detail: `until ${fmtDate(end(valid))}`, issued: valid.issued, until: end(valid) };
  const last = byDate[0];
  return last ? { yes: false, label: 'Not certified', tone: 'neutral', detail: last.revoked ? `withdrawn ${fmtDate(last.revoked)}` : `expired ${fmtDate(end(last))}` } : null;
};

export function certification(S: SchemeConfig, sd: SchemeData, ops: OpsState) {
  const all = certificates(S, ops, sd);
  const byShip = new Map<string, Certificate[]>();
  for (const c of all) if (c.vesselId) byShip.set(c.vesselId, [...(byShip.get(c.vesselId) ?? []), c]);
  const offices = all.filter((c) => c.kind === 'Office');
  const none: Certified = { yes: false, label: 'Not certified', tone: 'neutral' };
  return {
    ship: (v: Pick<Vessel, 'id'>): Certified => {
      const has = read(byShip.get(v.id) ?? []);
      if (has?.yes) return has;
      const planned = sd.audits.filter((a) => a.vesselId === v.id && a.status !== 'Approved' && a.date >= TODAY).sort((a, b) => a.date.localeCompare(b.date))[0];
      return planned ? { ...none, detail: `${S.audit.toLowerCase()} on ${fmtDate(planned.date)}` } : has ?? none;
    },
    /** Seagoing: the office certificate of the company itself, next to the certificates of its ships. */
    office: (c: Pick<Company, 'id' | 'name' | 'aka'>): Certified => read(offices.filter((x) => (x.companyId ? x.companyId === c.id : x.company === (c.aka ?? c.name)))) ?? none,
  };
}

/** Order of a certificate column: certified by end date, then the ones without a certificate. */
export const certRank = (c: Certified) => `${c.yes ? 0 : 1} ${c.until ?? ''}`;
