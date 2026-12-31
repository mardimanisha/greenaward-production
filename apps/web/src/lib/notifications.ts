'use client';

import { useMemo } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import type { IconName } from '@/components/Icon';
import { attends, can, canOpen, seesAudit } from './access';
import { applicationTitle, isOpen, programmeLabel } from './applications';
import { allFindings, countGaps } from './findings';
import { fmtDate, statusLabel, TODAY } from './format';
import { addDays, certificates, certStatus, daysFrom, dueList, invoices, isApplicationFee, money } from './operations';
import { useOps } from './ops-store';
import { useWorkspace } from './platform';
import { routes } from './routes';
import { atName } from './schemes';

export type NoteGroup = 'applications' | 'audits' | 'certificates' | 'invoices' | 'checklists';
export interface Note {
  key: string; group: NoteGroup; icon: IconName; tone: string; title: string; text: string;
  /** The day it started waiting; items without one come last. */
  date?: string;
  /** The application, audit, certificate or list the item is about. */
  href: string;
}

/**
 * What waits for the signed-in person, newest first. The bell in the top bar and "To do" on the dashboard show this same
 * list. Something leaves it by itself once it is dealt with.
 */
export function useNotifications(scheme: SchemeKey): Note[] {
  const { S, sd, ix, user, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  return useMemo(() => {
    const out: Note[] = [];
    const nameOf = (id?: string) => S.vessels.find((v) => v.id === id)?.name;
    const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

    if (canOpen(user, 'applications') && can(user, 'applications.decide')) {
      for (const a of sd.applications.filter(isOpen)) {
        const text = `${a.ref} · ${a.company} · ${a.kind === 'company' ? 'company registration' : programmeLabel(a).toLowerCase()}`;
        const base = { key: `app-${a.id}`, group: 'applications' as const, text, href: routes.applications(scheme, a.id) };
        if (a.status === 'New') out.push({ ...base, icon: 'inbox', tone: 'brand', title: `New application: ${applicationTitle(a)}`, date: a.received });
        else if (a.status === 'Under review') out.push({ ...base, icon: 'inbox', tone: 'warn', title: `Initial review not finished: ${applicationTitle(a)}`, date: a.received });
        else out.push({ ...base, icon: 'clock', tone: '', title: `Waiting for more information: ${applicationTitle(a)}`, date: a.history.at(-1)?.date ?? a.received });
      }
    }

    if (can(user, 'audits.fillOwn') && !can(user, 'audits.viewAll')) {
      for (const a of sd.audits.filter((x) => attends(x, user.name) && (x.status === 'Planned' || x.status === 'In progress'))) {
        out.push({ key: `mine-${a.id}`, group: 'audits', icon: 'clipboard', tone: a.status === 'In progress' ? 'warn' : 'brand', title: `${nameOf(a.vesselId) ?? a.ref}: assigned to you`, text: `${a.ref} · ${atName(S, a.auditType)} on ${fmtDate(a.date)} · ${statusLabel(a.status).toLowerCase()}`, href: routes.auditSheet(scheme, a.id) });
      }
    }
    if (can(user, 'audits.review')) {
      for (const a of sd.audits.filter((x) => x.status === 'Submitted' && seesAudit(user, x))) {
        out.push({ key: `rev-${a.id}`, group: 'audits', icon: 'clipboard', tone: 'warn', title: `${nameOf(a.vesselId) ?? a.ref} is waiting for review`, text: `${a.ref} · ${atName(S, a.auditType)} · submitted by ${a.person}`, date: a.date, href: routes.auditSheet(scheme, a.id) });
      }
    }
    if (canOpen(user, 'due')) {
      const late = dueList(S, sd, ops).filter((r) => r.overdue);
      if (late.length) out.push({ key: 'overdue', group: 'audits', icon: 'alert', tone: 'bad', title: `${late.length} ${(late.length === 1 ? S.unit : S.units).toLowerCase()} overdue for ${scheme === 'sea' ? 'a survey' : 'an inspection'}`, text: late.slice(0, 3).map((r) => r.vessel.name).join(', ') + (late.length > 3 ? ` and ${late.length - 3} more` : ''), href: routes.due(scheme, { when: 'overdue' }) });
    }
    if (can(user, 'findings.view') && canOpen(user, 'findings')) {
      const n = allFindings(S, sd, ix).filter((f) => seesAudit(user, f.audit)).length;
      if (n) out.push({ key: 'findings', group: 'audits', icon: 'alert', tone: 'bad', title: many(n, 'open finding'), text: `Raised during ${S.audits.toLowerCase()}`, href: routes.findings(scheme) });
    }

    /* Everyone hears that a certificate was withdrawn, for 30 days: with the ship and the reason. */
    for (const c of certificates(S, ops, sd).filter((x) => x.revoked && x.revoked <= TODAY && daysFrom(x.revoked) >= -30)) {
      const v = S.vessels.find((x) => x.id === c.vesselId);
      out.push({ key: `withdrawn-${c.id}`, group: 'certificates', icon: 'award', tone: 'bad', title: `Certificate withdrawn: ${v?.name ?? c.company}`, text: `${c.no} · ${fmtDate(c.revoked!)}${c.revokedNote ? ` · ${c.revokedNote}` : ''}`, date: c.revoked,
        href: v && can(user, 'register.view') ? routes.ships(scheme, v.ref) : can(user, 'certificates.view') ? routes.certificates(scheme) : routes.dashboard(scheme) });
    }
    /* Certificates to review or send: only for the people who can do that. */
    if (canOpen(user, 'certificates') && can(user, 'certificates.issue')) {
      for (const c of certificates(S, ops, sd)) {
        if (['Revoked', 'Expired'].includes(certStatus(c))) continue;
        const d = remote ? { reviewed: c.reviewedOn, sent: c.sentOn } : ops.certDispatch[c.id]?.version === c.version ? ops.certDispatch[c.id] : undefined;
        if (d?.sent) continue;
        const base = { key: `cert-${c.id}`, group: 'certificates' as const, icon: 'award' as const, text: `${c.no} · version ${c.version} · ${c.company}`, href: routes.certificates(scheme, c.id) };
        const what = nameOf(c.vesselId) ?? c.company;
        if (d?.reviewed) out.push({ ...base, tone: 'warn', title: `Certificate of ${what} not sent to the client`, date: d.reviewed });
        else if (c.issued >= addDays(TODAY, -30)) out.push({ ...base, tone: 'brand', title: `New certificate to review: ${what}`, date: c.issued });
      }
    }

    /* Invoices: drafts to approve, travel costs entered by surveyors, invoices not sent, application fees waiting for payment. */
    if (canOpen(user, 'invoices')) {
      const list = invoices(S, sd, ops);
      const inv = { group: 'invoices' as const, icon: 'coin' as const };
      const drafts = can(user, 'invoices.approve') ? list.filter((i) => i.status === 'To raise' && ops.invoiceExtras[i.id]?.draftOn && ops.invoiceExtras[i.id]?.draftBy !== user.name).length : 0;
      if (drafts) out.push({ ...inv, key: 'inv-draft', tone: 'warn', title: `${many(drafts, 'draft invoice')} to approve`, text: 'Approving raises the invoice', href: routes.invoices(scheme, 'Draft') });
      if (can(user, 'invoices.manage')) {
        const waiting = list.filter((i) => i.status === 'To raise' && !ops.invoiceExtras[i.id]?.draftOn);
        if (waiting.length) out.push({ ...inv, key: 'inv-raise', tone: 'warn', title: `${many(waiting.length, 'invoice')} to raise`, text: `${money(waiting.reduce((n, i) => n + i.net + i.vat, 0))} including VAT`, href: routes.invoices(scheme, 'To raise') });
        for (const [id, x] of Object.entries(ops.travelCosts)) {
          const audit = sd.audits.find((a) => a.id === id);
          if (!audit || Object.values(ops.invoiceExtras).some((e) => e.lines?.some((l) => l.id === `travel-${id}`))) continue;
          out.push({ ...inv, key: `travel-${id}`, tone: 'brand', title: `Travel costs entered: ${nameOf(audit.vesselId) ?? audit.ref}`, text: `${money(x.amount)} by ${x.by}`, date: x.on, href: routes.invoices(scheme, 'To raise') });
        }
        for (const i of list.filter((x) => x.status === 'Raised' && isApplicationFee(x))) {
          out.push({ ...inv, key: `fee-${i.id}`, tone: 'brand', title: `Application fee invoice: ${nameOf(i.vesselId) ?? i.company}`, text: `${money(i.net + i.vat)} · waiting for payment`, date: i.date, href: routes.invoices(scheme, 'Raised') });
        }
      }
      if (can(user, 'invoices.manage') || can(user, 'certificates.issue')) {
        const unsent = list.filter((i) => i.status === 'Raised' && !ops.invoiceExtras[i.id]?.sentOn).length;
        if (unsent) out.push({ ...inv, key: 'inv-unsent', tone: 'warn', title: `${many(unsent, 'raised invoice')} not sent to the client`, text: 'Invoices › Raised', href: routes.invoices(scheme, 'Raised') });
      }
    }

    if (can(user, 'checklists.manage') && canOpen(user, 'matrix')) {
      const gaps = countGaps(S, sd);
      if (gaps) out.push({ key: 'gaps', group: 'checklists', icon: 'table', tone: 'warn', title: `${gaps} ${S.unit.toLowerCase()} and ${S.audit.toLowerCase()} type${gaps === 1 ? ' pair has' : ' pairs have'} no checklist`, text: 'Assignment matrix', href: routes.matrix(scheme) });
    }
    return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  }, [S, sd, ix, ops, user, remote, scheme]);
}
