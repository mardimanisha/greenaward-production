'use client';

import type { SchemeKey } from '@gaf/checklist-schema';
import type { RegisterVessel } from '@/lib/api-data';
import { certificates, invoiceTotals, type Invoice } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { useLocalRegister } from '@/lib/register-local';
import { stageOf } from './InvoiceDetails';
import type { InvoiceParty, InvoiceSheet } from './InvoiceDoc';

type Billed = Pick<Invoice, 'company' | 'companyId' | 'vesselId'> & { id?: string; what?: string };

/** What an invoice shows and who it goes to: for the Invoices page and the documents of a ship. */
export function useInvoiceSheets(scheme: SchemeKey) {
  const { S, companies, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  const local = useLocalRegister(scheme, S.vessels);
  const companyOf = (i: Billed) => (remote ? companies.find((c) => (i.companyId ? c.id === i.companyId : c.name === i.company)) : local.companies.find((c) => c.aka === i.company));
  /** Where an invoice goes: the ship's own invoice addresses when it has them, or else the company's. */
  const emailsOf = (i: Billed): string[] => {
    const own = (S.vessels.find((v) => v.id === i.vesselId) as RegisterVessel | undefined)?.invoiceEmails;
    const c = companyOf(i);
    return own?.length ? own : [c?.invoiceEmail, ...(c?.moreInvoiceEmails ?? [])].filter((e): e is string => !!e);
  };
  const partyOf = (i: Billed): InvoiceParty => {
    const v = S.vessels.find((x) => x.id === i.vesselId);
    return { company: companyOf(i), ship: v?.name, shipType: v?.type, emails: emailsOf(i), billing: i.vesselId ? ops.shipBilling[i.vesselId] : undefined };
  };
  /** The certificate printed under the reference: the ship's own, or the company's for an office audit. An application has none yet. */
  const certOf = (i: Billed) => {
    if (i.what && /application fee/i.test(i.what)) return undefined;
    const list = certificates(S, ops).filter((c) => !c.interim && !c.revoked && (i.vesselId ? c.vesselId === i.vesselId : c.kind === 'Office' && (i.companyId && c.companyId ? c.companyId === i.companyId : c.company === i.company)));
    const c = list.find((x) => `inv-${x.id}` === i.id) ?? list[0];
    return c ? { no: c.no, issued: c.issued } : undefined;
  };
  const sheetOf = (i: Invoice): InvoiceSheet => {
    const t = invoiceTotals(i, ops);
    const st = stageOf(i, ops);
    return { kind: 'invoice', no: i.no, date: i.date, company: i.company, lines: t.lines, net: t.net, vat: t.vat, rate: t.rate, draft: st === 'To raise' || st === 'Draft', po: ops.invoiceExtras[i.id]?.po, cert: certOf(i) };
  };
  return { certOf, companyOf, emailsOf, partyOf, sheetOf };
}
