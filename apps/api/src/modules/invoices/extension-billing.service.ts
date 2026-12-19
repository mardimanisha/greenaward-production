import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import type { Prisma } from '../../generated/prisma/client';
import { INVOICE_INCLUDE, InvoicesService, vatFor } from './invoices.service';

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
const todayUtc = () => new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);

/** Finance's side of certificate extensions: each one is invoiced once, or marked as no charge with the reason. */
@Injectable()
export class ExtensionBillingService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly invoices: InvoicesService) {}

  private async load(actor: Actor, id: string) {
    const event = await this.database.db.certificateEvent.findFirst({
      where: { id, kind: 'Extension' },
      include: { certificate: { include: { company: { select: { country: true } }, vessel: { select: { flag: true } } } } },
    });
    if (!event) throw new NotFoundException();
    assertInScheme(actor, event.certificate);
    return event;
  }

  /** Claims the extension, so two people cannot both invoice it. */
  private async settle(tx: Prisma.TransactionClient, id: string, from: (string | null)[], data: Prisma.CertificateEventUpdateManyMutationInput) {
    const { count } = await tx.certificateEvent.updateMany({ where: { id, OR: from.map((billing) => ({ billing })) }, data });
    if (!count) throw new ConflictException('This extension has been dealt with already. Reload the page to see how.');
  }

  /** Also after "no charge", when Finance decides to invoice it after all. */
  async invoice(actor: Actor, id: string, net: number) {
    const e = await this.load(actor, id), c = e.certificate;
    const vat = vatFor(c.vesselId ? c.vessel?.flag ?? null : c.company.country, net);
    const issued = todayUtc();
    return this.database.db.$transaction(async (tx) => {
      await this.settle(tx, id, [null, 'No charge'], { billing: 'Invoiced', billedOn: issued, billedBy: actor.userId, billingNote: null });
      const number = await this.invoices.nextNumber(tx, issued.getUTCFullYear());
      const i = await tx.invoice.create({
        data: {
          scheme: c.scheme, number, companyId: c.companyId, vesselId: c.vesselId, certificateEventId: id, issuedOn: issued, dueOn: new Date(issued.getTime() + 30 * 864e5),
          description: `${c.number} · certificate extension from ${ymd(e.fromOn)} to ${ymd(e.toOn)}`, net, vat, amount: net + vat,
        },
        include: INVOICE_INCLUDE,
      });
      await this.log.record(actor, { action: 'invoice.raise', entity: 'invoice', entityId: i.id, scheme: c.scheme, after: { number, company: i.company.name, what: i.description, net, vat } }, tx);
      return this.invoices.view(i);
    });
  }

  async noCharge(actor: Actor, id: string, note: string) {
    const e = await this.load(actor, id), c = e.certificate;
    await this.database.db.$transaction(async (tx) => {
      await this.settle(tx, id, [null], { billing: 'No charge', billedOn: todayUtc(), billedBy: actor.userId, billingNote: note.trim() });
      await this.log.record(actor, { action: 'certificate.extension-no-charge', entity: 'certificate', entityId: c.id, scheme: c.scheme, after: { number: c.number, until: ymd(e.toOn), note: note.trim() } }, tx);
    });
    return { ok: true };
  }
}
