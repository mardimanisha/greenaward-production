import Link from 'next/link';
import type { Vessel } from '@gaf/checklist-schema';
import type { Application } from '@/lib/applications';
import { routes } from '@/lib/routes';
import type { SchemeConfig } from '@/lib/schemes';

/** What the system already has with the same IMO or ENI number, or the same company name. */
export interface RegisterCheck {
  vessel?: Vessel;
  /** The company's name as it is on the register. */
  company?: string;
  /** The ship is on the register, but under another company than the one that applied. */
  otherCompany: boolean;
  /** Other open applications for the same number. */
  others: Application[];
}

/** Tells the reviewer, before deciding, that a ship or company is already in the system and what accepting does with it. */
export function RegisterNotice({ S, app, check }: { S: SchemeConfig; app: Application; check: RegisterCheck }) {
  const { vessel, company, otherCompany, others } = check;
  const unit = S.unit.toLowerCase();
  if (!vessel && !others.length && !company) return null;
  return (
    <div className={`status-banner${vessel || others.length ? ' warn' : ''}`} role="note">
      <span className="sb-ico"><i>{vessel || others.length ? '!' : 'i'}</i></span>
      <span className="sb-msg" style={{ display: 'grid', gap: 6 }}>
        {vessel && otherCompany ? (
          <span><b>This {unit} is on the register under another company.</b> {S.idLabel} {vessel.ref} is {vessel.name} of {vessel.company}, but {app.company} applied. It cannot be accepted until this is cleared up: ask the client for proof of ownership, or reject. <Link href={routes.ships(S.key, vessel.ref)}>View {vessel.name}</Link></span>
        ) : vessel ? (
          <span><b>This {unit} is already on the register.</b> {S.idLabel} {vessel.ref} is {vessel.name} of {vessel.company}. Accepting uses that record: no second {unit} or company is made. <Link href={routes.ships(S.key, vessel.ref)}>View {vessel.name}</Link></span>
        ) : null}
        {others.length ? <span><b>There is another open application with this {S.idLabel} number:</b> {others.map((o) => `${o.ref} from ${o.company}`).join(', ')}.</span> : null}
        {!vessel && company ? <span>{app.kind === 'company' ? <><b>{company} is already on the register.</b> Approving does not add it again.</> : <>{company} is already on the register. The new {unit} is added to it.</>}</span> : null}
      </span>
    </div>
  );
}
