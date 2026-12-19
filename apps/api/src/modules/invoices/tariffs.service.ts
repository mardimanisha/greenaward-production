import { BadRequestException, Injectable } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { DatabaseService } from '../../database/database.service';
import type { Tariff } from '../../generated/prisma/client';
import type { UpdateTariffsDto } from './tariffs.dto';

/** The lines invoices take their amount from. They always need one; the other lines are for reference. */
const INVOICED: Record<SchemeKey, string[]> = {
  sea: ['application', 'office', 'annual'],
  inland: ['push', 'below-1250', 'below-2500', 'cruise'],
};
/** The Inland tariff line for a vessel type. */
export const inlandTariff = (type: string) => (type === 'cruise' || type === 'terminal' ? 'cruise' : type === 'push' ? 'push' : type === 'sand' || type === 'dry' ? 'below-2500' : 'below-1250');

/** The fee schedule of each workspace: read by everyone who sees invoices, changed by Finance and administrators. */
@Injectable()
export class TariffsService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService) {}

  private view(scheme: SchemeKey, t: Tariff) {
    return { key: t.key, name: t.name, amount: t.amount === null ? null : Number(t.amount), note: t.note, invoiced: INVOICED[scheme].includes(t.key) };
  }

  async list(scheme: SchemeKey) {
    const rows = await this.database.db.tariff.findMany({ where: { scheme }, orderBy: { position: 'asc' } });
    return rows.map((t) => this.view(scheme, t));
  }

  /** Looks up the current fee of a line, in euros without VAT. */
  async fees(scheme: SchemeKey): Promise<(key: string) => number> {
    const amounts = new Map((await this.list(scheme)).map((t) => [t.key, t.amount]));
    return (key) => {
      const amount = amounts.get(key);
      if (!amount) throw new Error(`No ${scheme} tariff for "${key}".`);
      return amount;
    };
  }

  async update(actor: Actor, scheme: SchemeKey, dto: UpdateTariffsDto) {
    await this.database.db.$transaction(async (tx) => {
      const current = new Map((await tx.tariff.findMany({ where: { scheme } })).map((t) => [t.key, t]));
      for (const change of dto.tariffs) {
        const before = current.get(change.key);
        if (!before) throw new BadRequestException(`There is no tariff "${change.key}" in this workspace.`);
        if (change.amount === null && INVOICED[scheme].includes(change.key)) throw new BadRequestException(`${before.name} needs an amount: invoices use it.`);
        const note = change.note === undefined ? before.note : change.note.trim() || null;
        const was = { amount: before.amount === null ? null : Number(before.amount), note: before.note };
        if (was.amount === change.amount && was.note === note) continue;
        await tx.tariff.update({ where: { scheme_key: { scheme, key: change.key } }, data: { amount: change.amount, note, updatedBy: actor.userId } });
        await this.log.record(actor, { action: 'tariff.update', entity: 'tariff', entityId: `${scheme}:${change.key}`, scheme, before: was, after: { amount: change.amount, note } }, tx);
      }
    });
    return this.list(scheme);
  }
}
