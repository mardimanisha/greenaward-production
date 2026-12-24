import type { SchemeKey } from '@gaf/checklist-schema';
import type { Company, RegisterVessel } from '@/lib/api-data';
import { portOf, type Certificate } from '@/lib/operations';
import type { SchemeConfig } from '@/lib/schemes';
import type { SchemeData } from '@/lib/seed';
import type { CertSheet } from './CertificateDoc';

const OFFICE_LABEL: Record<string, string> = { oil: 'Oil tankers', chem: 'Chemical tankers', bulk: 'Bulk carriers', gcc: 'Bulk carriers', cement: 'Bulk carriers', cont: 'Container carriers', lng: 'LNG carriers', lpg: 'LPG carriers', off: 'Offshore supply ship', roro: 'Ro-Ro cargo ship' };

/** What the certificate shows, from the register and the completed surveys (as on the example certificates). */
export function certSheetOf(scheme: SchemeKey, S: SchemeConfig, sd: SchemeData, companies: Company[], c: Certificate): CertSheet {
  const company = companies.find((x) => (c.companyId ? x.id === c.companyId : x.name === c.company));
  const v = S.vessels.find((x) => x.id === c.vesselId);
  const surveys = !v ? [] : sd.audits
    .filter((a) => a.vesselId === v.id && (a.status === 'Approved' || a.status === 'Submitted') && ['annual1', 'annual2', 'intermediate'].includes(a.auditType) && a.date >= c.issued)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({ kind: a.auditType as 'annual1' | 'annual2' | 'intermediate', date: a.date, place: portOf(v.id), surveyor: a.person }));
  return {
    scheme, cert: c, holder: v?.name ?? c.company, owner: v?.owner ?? v?.company ?? c.company, manager: c.company,
    refLabel: v?.type === 'terminal' ? 'Site ID' : scheme === 'sea' ? 'IMO number' : S.idLabel, ref: v?.ref ?? '',
    address: company?.address ?? undefined,
    officeTypes: c.kind === 'Office' ? [...new Set([
      ...(company?.shipTypes ?? []),
      ...(S.vessels as RegisterVessel[]).filter((x) => (c.companyId && x.companyId ? x.companyId === c.companyId : x.company === c.company)).map((x) => x.type),
    ].map((t) => OFFICE_LABEL[t]).filter(Boolean))] : undefined,
    surveys,
  };
}
